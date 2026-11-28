// controllers/conversationsController.js — MESSAGERIE & DEMANDES SUPPORT (LOT 3 RM-31)
const crypto = require('crypto');
const { supabaseAdmin } = require('../config/supabase');
const { applyTenantFilter } = require('../middleware/guards');
const { emitToUser, emitNotification } = require('../services/socketService');
const { ensureConversationLinks, notifyNewMessage } = require('../services/messagingService');
const { logActivity } = require('../models/activityLogger');

const DEMANDE_TYPES = ['probleme', 'facture', 'materiel', 'autre'];
const DEMANDE_TYPE_LABELS = {
  probleme: 'Problème',
  facture: 'Facture',
  materiel: 'Matériel',
  autre: 'Autre',
};
const DEMANDE_STATUTS = ['ouverte', 'en_cours', 'resolue'];
const DEMANDE_STATUT_LABELS = {
  ouverte: 'Ouverte',
  en_cours: 'En cours',
  resolue: 'Résolue',
};

function isMissingSchemaError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the') ||
    msg.includes('schema cache')
  );
}

async function getTenantSettings(tenantId) {
  if (!tenantId) return {};
  try {
    const { data } = await supabaseAdmin
      .from('tenants')
      .select('settings')
      .eq('id', tenantId)
      .maybeSingle();
    return data?.settings && typeof data.settings === 'object' ? data.settings : {};
  } catch (_) {
    return {};
  }
}

async function isCommunityChannelsEnabled(tenantId) {
  const settings = await getTenantSettings(tenantId);
  // RM-31 : Canaux masqués par défaut sauf si explicitement activés par l'établissement
  return settings.canaux_communaute_actif === true;
}

// Garantir l'existence d'un canal communautaire pour le coworking uniquement si activé
async function ensureCommunityChannels(userId, tenantId = null) {
  try {
    let q = supabaseAdmin.from('tenants').select('id, nom, is_active, settings').eq('is_active', true);
    if (tenantId) q = q.eq('id', tenantId);
    const { data: tenants } = await q;

    for (const t of tenants || []) {
      if (t.settings?.canaux_communaute_actif !== true) continue;
      const channelTitle = `Canal Communauté — ${t.nom}`;
      let { data: channel } = await supabaseAdmin
        .from('conversations')
        .select('id, title, type, tenant_id')
        .eq('tenant_id', t.id)
        .eq('type', 'group')
        .ilike('title', '%Canal Communauté%')
        .maybeSingle();

      if (!channel) {
        const { data: newChan } = await supabaseAdmin
          .from('conversations')
          .insert({
            title: channelTitle,
            type: 'group',
            tenant_id: t.id,
          })
          .select()
          .single();
        channel = newChan;
      }

      if (channel && userId) {
        const { data: isMem } = await supabaseAdmin
          .from('conversation_members')
          .select('conversation_id')
          .eq('conversation_id', channel.id)
          .eq('user_id', userId)
          .maybeSingle();

        if (!isMem) {
          await supabaseAdmin.from('conversation_members').insert({
            conversation_id: channel.id,
            user_id: userId,
          });
        }
      }
    }
  } catch (err) {
    console.warn('⚠️ ensureCommunityChannels:', err.message);
  }
}

async function listConversations(req, res) {
  try {
    const { page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const effectiveTenantId = req.tenantId || req.profile?.tenant_id || null;
    const canauxEnabled = await isCommunityChannelsEnabled(effectiveTenantId);

    // N'initialise les canaux communautaires que si activés par l'établissement
    if (canauxEnabled) {
      await ensureCommunityChannels(req.user.id, effectiveTenantId);
    }

    const { data: memberships, error: mErr } = await supabaseAdmin
      .from('conversation_members')
      .select('conversation_id, last_read_at')
      .eq('user_id', req.user.id);

    if (mErr) return res.status(500).json({ error: mErr.message });

    const convIds = (memberships || []).map(m => m.conversation_id);
    if (convIds.length === 0) {
      return res.json({ conversations: [], canaux_communaute_actif: canauxEnabled, total: 0 });
    }

    const { data: conversations, error, count } = await supabaseAdmin
      .from('conversations')
      .select('*, tenants(id, nom, logo_url)', { count: 'exact' })
      .in('id', convIds)
      .order('updated_at', { ascending: false })
      .range(offset, offset + parseInt(limit) - 1);

    if (error) return res.status(500).json({ error: error.message });

    const visibleConversations = (conversations || []).filter((conv) => {
      if (canauxEnabled) return true;
      const isChannel = conv.type === 'group' || /canal/i.test(conv.title || '');
      return !isChannel;
    });

    const enriched = await Promise.all(visibleConversations.map(async (conv) => {
      const { data: lastMsg } = await supabaseAdmin
        .from('messages')
        .select('id, content, sender_id, created_at, profiles(id, prenom, nom, role)')
        .eq('conversation_id', conv.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const membership = memberships.find(m => m.conversation_id === conv.id);
      const lastRead = membership?.last_read_at || '1970-01-01T00:00:00Z';

      const { count: unreadCount } = await supabaseAdmin
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('conversation_id', conv.id)
        .neq('sender_id', req.user.id)
        .gt('created_at', lastRead);

      return { ...conv, last_message: lastMsg, unread_count: unreadCount || 0 };
    }));

    res.json({
      conversations: enriched,
      canaux_communaute_actif: canauxEnabled,
      pagination: { page: parseInt(page), limit: parseInt(limit), total: canauxEnabled ? (count || 0) : enriched.length },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createConversation(req, res) {
  try {
    const { title, type = 'support' } = req.body;

    const { data: conv, error } = await supabaseAdmin
      .from('conversations')
      .insert({ title: title || 'Support DeskyWork', type, created_by: req.user.id, tenant_id: req.tenantId })
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });

    await supabaseAdmin.from('conversation_members').insert({
      conversation_id: conv.id,
      user_id: req.user.id,
    });

    const { added } = await ensureConversationLinks(supabaseAdmin, conv.id, req.tenantId);
    (added || []).forEach(m => {
      emitToUser(m, 'conversation:update', { conversation_id: conv.id, last_message: null, title: conv.title });
    });

    res.json({ conversation: conv });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getConversation(req, res) {
  try {
    let { data: membership } = await supabaseAdmin
      .from('conversation_members')
      .select('*')
      .eq('conversation_id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    const { data: conversation, error } = await supabaseAdmin
      .from('conversations')
      .select('*, tenants(id, nom, logo_url)')
      .eq('id', req.params.id)
      .single();

    if (error || !conversation) return res.status(404).json({ error: 'Conversation introuvable.' });

    // Pour les canaux communautaires (type group), inscription automatique
    if (!membership && (conversation.type === 'group' || req.profile?.role === 'super_admin')) {
      const { data: newMem } = await supabaseAdmin
        .from('conversation_members')
        .insert({ conversation_id: conversation.id, user_id: req.user.id })
        .select('*')
        .single();
      membership = newMem;
    }

    if (!membership) return res.status(403).json({ error: 'Accès refusé.' });

    res.json({ conversation, membership });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listMessages(req, res) {
  try {
    const { page = 1, limit = 50 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let { data: membership } = await supabaseAdmin
      .from('conversation_members')
      .select('*')
      .eq('conversation_id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (!membership) {
      const { data: conv } = await supabaseAdmin.from('conversations').select('id, type').eq('id', req.params.id).maybeSingle();
      if (conv?.type === 'group' || req.profile?.role === 'super_admin') {
        const { data: newMem } = await supabaseAdmin.from('conversation_members').insert({ conversation_id: req.params.id, user_id: req.user.id }).select('*').single();
        membership = newMem;
      }
    }

    if (!membership) return res.status(403).json({ error: 'Accès refusé.' });

    const { data: messages, error, count } = await supabaseAdmin
      .from('messages')
      .select('*, profiles!sender_id (id, nom, prenom, photo_url, role)', { count: 'exact' })
      .eq('conversation_id', req.params.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + parseInt(limit) - 1);

    if (error) return res.status(500).json({ error: error.message });

    res.json({ messages: messages || [], pagination: { page: parseInt(page), limit: parseInt(limit), total: count || 0 } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createMessage(req, res) {
  try {
    const { content } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ error: 'Message vide.' });

    let { data: membership } = await supabaseAdmin
      .from('conversation_members')
      .select('*')
      .eq('conversation_id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle();

    if (!membership) {
      const { data: conv } = await supabaseAdmin.from('conversations').select('id, type').eq('id', req.params.id).maybeSingle();
      if (conv?.type === 'group' || req.profile?.role === 'super_admin') {
        const { data: newMem } = await supabaseAdmin.from('conversation_members').insert({ conversation_id: req.params.id, user_id: req.user.id }).select('*').single();
        membership = newMem;
      }
    }

    if (!membership) return res.status(403).json({ error: 'Accès refusé.' });

    const { data: message, error } = await supabaseAdmin
      .from('messages')
      .insert({ conversation_id: req.params.id, sender_id: req.user.id, content: content.trim() })
      .select('*, profiles!sender_id (id, nom, prenom, photo_url, role)')
      .single();

    if (error) return res.status(400).json({ error: error.message });

    await supabaseAdmin.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', req.params.id);

    await ensureConversationLinks(supabaseAdmin, req.params.id, req.tenantId);

    const { data: otherMembers } = await supabaseAdmin
      .from('conversation_members')
      .select('user_id')
      .eq('conversation_id', req.params.id)
      .neq('user_id', req.user.id);

    (otherMembers || []).forEach(m => {
      emitToUser(m.user_id, 'message:received', { conversation_id: req.params.id, message });
      emitToUser(m.user_id, 'conversation:update', { conversation_id: req.params.id, last_message: message });
    });

    await notifyNewMessage(supabaseAdmin, req.params.id, message, req.user.id);

    res.json({ message });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function markRead(req, res) {
  try {
    const { error } = await supabaseAdmin
      .from('conversation_members')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', req.params.id)
      .eq('user_id', req.user.id);

    if (error) return res.status(400).json({ error: error.message });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getUnreadCount(req, res) {
  try {
    const { data: memberships } = await supabaseAdmin
      .from('conversation_members')
      .select('conversation_id, last_read_at')
      .eq('user_id', req.user.id);

    if (!memberships || memberships.length === 0) return res.json({ count: 0 });

    let totalUnread = 0;
    for (const m of memberships) {
      const lastRead = m.last_read_at || '1970-01-01T00:00:00Z';
      const { count } = await supabaseAdmin
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('conversation_id', m.conversation_id)
        .neq('sender_id', req.user.id)
        .gt('created_at', lastRead);
      totalUnread += count || 0;
    }

    res.json({ count: totalUnread });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// Équipe du coworking (admin/staff dédiés) visible par le membre / le formateur
async function listTeam(req, res) {
  try {
    const { data: team } = await supabaseAdmin
      .from('profiles')
      .select('id, nom, prenom, email, telephone, role, photo_url')
      .in('role', ['super_admin', 'admin', 'staff'])
      .eq('tenant_id', req.tenantId)
      .order('prenom', { ascending: true });

    res.json({ team: team || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listAdminMembers(req, res) {
  try {
    const { search = '' } = req.query;

    let query = supabaseAdmin
      .from('profiles')
      .select('id, nom, prenom, email, telephone, type_membre, role, created_at')
      .in('role', ['member', 'guest', 'formateur'])
      .order('nom', { ascending: true });

    query = applyTenantFilter(query, req);

    if (search.trim()) {
      query = query.or(`nom.ilike.%${search}%,prenom.ilike.%${search}%,email.ilike.%${search}%`);
    }

    const { data, error } = await query.limit(100);
    if (error) return res.status(500).json({ error: error.message });
    res.json({ members: data || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createAdminConversation(req, res) {
  try {
    const { member_id, title } = req.body;
    if (!member_id) return res.status(400).json({ error: 'member_id requis.' });

    const { data: member } = await supabaseAdmin
      .from('profiles')
      .select('id, nom, prenom')
      .eq('id', member_id)
      .single();

    if (!member) return res.status(404).json({ error: 'Membre introuvable.' });

    const { data: existingMemberships } = await supabaseAdmin
      .from('conversation_members')
      .select('conversation_id')
      .eq('user_id', req.user.id);

    if (existingMemberships && existingMemberships.length > 0) {
      const adminConvIds = existingMemberships.map(m => m.conversation_id);
      const { data: memberInConvs } = await supabaseAdmin
        .from('conversation_members')
        .select('conversation_id')
        .in('conversation_id', adminConvIds)
        .eq('user_id', member_id);

      if (memberInConvs && memberInConvs.length > 0) {
        const convId = memberInConvs[0].conversation_id;
        const { data: conv } = await supabaseAdmin.from('conversations').select('*').eq('id', convId).single();
        return res.json({ conversation: conv, existing: true });
      }
    }

    const convTitle = title || `${member.prenom} ${member.nom}`;
    const { data: conv, error } = await supabaseAdmin
      .from('conversations')
      .insert({ title: convTitle, type: 'support', created_by: req.user.id, tenant_id: req.tenantId })
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });

    await supabaseAdmin.from('conversation_members').insert([
      { conversation_id: conv.id, user_id: req.user.id },
      { conversation_id: conv.id, user_id: member_id },
    ]);

    emitToUser(member_id, 'conversation:update', {
      conversation_id: conv.id,
      last_message: null,
      title: convTitle,
    });

    res.status(201).json({ conversation: conv, existing: false });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listAdminConversations(req, res) {
  try {
    const { page = 1, limit = 50, search = '' } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    // Initialise les canaux communautaires
    await ensureCommunityChannels(req.user.id, req.tenantId);

    let query = supabaseAdmin
      .from('conversations')
      .select('*', { count: 'exact' })
      .order('updated_at', { ascending: false });

    query = applyTenantFilter(query, req);

    const { data: conversations, error, count } = await query.range(offset, offset + parseInt(limit) - 1);
    if (error) return res.status(500).json({ error: error.message });

    const enriched = await Promise.all((conversations || []).map(async (conv) => {
      const { data: members } = await supabaseAdmin
        .from('conversation_members')
        .select('user_id')
        .eq('conversation_id', conv.id);

      const memberIds = (members || []).map(m => m.user_id);

      const { data: profiles } = await supabaseAdmin
        .from('profiles')
        .select('id, nom, prenom, email, role, type_membre')
        .in('id', memberIds);

      const memberProfile = (profiles || []).find(p => !['super_admin', 'admin', 'staff'].includes(p.role));
      const staffProfiles = (profiles || []).filter(p => ['super_admin', 'admin', 'staff'].includes(p.role));

      const { data: lastMsg } = await supabaseAdmin
        .from('messages')
        .select('id, content, sender_id, created_at')
        .eq('conversation_id', conv.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const { data: adminMembership } = await supabaseAdmin
        .from('conversation_members')
        .select('last_read_at')
        .eq('conversation_id', conv.id)
        .eq('user_id', req.user.id)
        .maybeSingle();

      const lastRead = adminMembership?.last_read_at || '1970-01-01T00:00:00Z';
      const { count: unreadCount } = await supabaseAdmin
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('conversation_id', conv.id)
        .neq('sender_id', req.user.id)
        .gt('created_at', lastRead);

      return {
        ...conv,
        member: memberProfile || null,
        staff: staffProfiles || [],
        last_message: lastMsg,
        unread_count: unreadCount || 0,
      };
    }));

    let result = enriched;
    if (search.trim()) {
      const s = search.toLowerCase();
      result = enriched.filter(c =>
        c.member && (
          (c.member.nom || '').toLowerCase().includes(s) ||
          (c.member.prenom || '').toLowerCase().includes(s) ||
          (c.member.email || '').toLowerCase().includes(s)
        )
      );
    }

    const canauxEnabled = await isCommunityChannelsEnabled(req.tenantId);
    res.json({
      conversations: result,
      canaux_communaute_actif: canauxEnabled,
      pagination: { page: parseInt(page), limit: parseInt(limit), total: count || 0 },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// ── DEMANDES SUPPORT MEMBRES (RM-31 + Amendement Admin) ─────────────────────

async function listMyDemandes(req, res) {
  try {
    const effectiveTenantId = req.tenantId || req.profile?.tenant_id || null;
    const { data, error } = await supabaseAdmin
      .from('demandes_support')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false });

    if (!error) {
      return res.json({ demandes: data || [] });
    }

    if (!isMissingSchemaError(error)) {
      return res.status(500).json({ error: error.message });
    }

    // Fallback pré-migration dans tenants.settings.member_demandes_support
    const settings = await getTenantSettings(effectiveTenantId);
    const list = Array.isArray(settings.member_demandes_support) ? settings.member_demandes_support : [];
    const own = list
      .filter((d) => d.user_id === req.user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return res.json({ demandes: own, storage: 'settings_fallback' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createMyDemande(req, res) {
  try {
    const rawType = String(req.body?.type || 'autre').trim().toLowerCase();
    const type = DEMANDE_TYPES.includes(rawType) ? rawType : null;
    const sujet = String(req.body?.sujet || '').trim();
    const description = String(req.body?.description || '').trim();

    if (!type) {
      return res.status(400).json({ error: 'Type de demande invalide (probleme, facture, materiel, autre).' });
    }
    if (!sujet || sujet.length < 3) {
      return res.status(400).json({ error: 'Veuillez indiquer un sujet (au moins 3 caractères).' });
    }
    if (!description || description.length < 5) {
      return res.status(400).json({ error: 'Veuillez décrire votre demande (au moins 5 caractères).' });
    }

    const effectiveTenantId = req.tenantId || req.profile?.tenant_id || null;
    const now = new Date().toISOString();
    let created = null;

    const { data, error } = await supabaseAdmin
      .from('demandes_support')
      .insert({
        tenant_id: effectiveTenantId,
        user_id: req.user.id,
        type,
        sujet,
        description,
        statut: 'ouverte',
      })
      .select('*')
      .single();

    if (!error && data) {
      created = data;
    } else if (isMissingSchemaError(error)) {
      const settings = await getTenantSettings(effectiveTenantId);
      const list = Array.isArray(settings.member_demandes_support) ? [...settings.member_demandes_support] : [];
      created = {
        id: crypto.randomUUID(),
        tenant_id: effectiveTenantId,
        user_id: req.user.id,
        type,
        sujet,
        description,
        statut: 'ouverte',
        reponse_admin: null,
        traite_par: null,
        traite_at: null,
        created_at: now,
        updated_at: now,
      };
      list.unshift(created);
      if (effectiveTenantId) {
        await supabaseAdmin
          .from('tenants')
          .update({ settings: { ...settings, member_demandes_support: list.slice(0, 500) }, updated_at: now })
          .eq('id', effectiveTenantId);
      }
    } else {
      return res.status(400).json({ error: error?.message || 'Impossible de créer la demande.' });
    }

    // Notifier l'équipe admin/staff de l'établissement
    try {
      const memberName = `${req.profile?.prenom || ''} ${req.profile?.nom || ''}`.trim() || req.user.email || 'Un membre';
      const typeLabel = DEMANDE_TYPE_LABELS[type] || type;
      let staffQuery = supabaseAdmin
        .from('profiles')
        .select('id')
        .in('role', ['super_admin', 'admin', 'staff']);
      if (effectiveTenantId) staffQuery = staffQuery.eq('tenant_id', effectiveTenantId);
      const { data: staffRows } = await staffQuery;
      for (const s of staffRows || []) {
        const notif = {
          user_id: s.id,
          type: 'nouvelle_demande_support',
          canal: 'Dashboard',
          message: `Nouvelle demande (${typeLabel}) de ${memberName} : « ${sujet} ». [Lien: /admin/messages?tab=demandes]`,
        };
        await supabaseAdmin.from('notifications').insert(notif).catch(() => {});
        try { emitNotification(s.id, notif); } catch (_) {}
      }
    } catch (_) {}

    await logActivity(supabaseAdmin, {
      tenantId: effectiveTenantId,
      actor: req.profile,
      action: 'creation',
      entiteType: 'demande_support',
      entiteId: created.id,
      details: `Demande support (${DEMANDE_TYPE_LABELS[type]}) : ${sujet}`,
    }).catch(() => {});

    res.status(201).json({
      demande: created,
      message: 'Votre demande a bien été transmise à l\'équipe de l\'établissement.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listAdminDemandes(req, res) {
  try {
    const { statut, type } = req.query;
    const effectiveTenantId = req.tenantId || req.profile?.tenant_id || null;
    const canauxEnabled = await isCommunityChannelsEnabled(effectiveTenantId);

    let rows = [];
    let query = supabaseAdmin
      .from('demandes_support')
      .select('*, profiles!user_id(id, nom, prenom, email, telephone)')
      .order('created_at', { ascending: false });
    query = applyTenantFilter(query, req);
    if (statut && DEMANDE_STATUTS.includes(statut)) query = query.eq('statut', statut);
    if (type && DEMANDE_TYPES.includes(type)) query = query.eq('type', type);

    const { data, error } = await query;
    if (!error) {
      rows = data || [];
    } else if (isMissingSchemaError(error)) {
      const settings = await getTenantSettings(effectiveTenantId);
      let list = Array.isArray(settings.member_demandes_support) ? settings.member_demandes_support : [];
      if (statut && DEMANDE_STATUTS.includes(statut)) list = list.filter((d) => d.statut === statut);
      if (type && DEMANDE_TYPES.includes(type)) list = list.filter((d) => d.type === type);
      const userIds = [...new Set(list.map((d) => d.user_id).filter(Boolean))];
      let profMap = {};
      if (userIds.length > 0) {
        const { data: profs } = await supabaseAdmin
          .from('profiles')
          .select('id, nom, prenom, email, telephone')
          .in('id', userIds);
        (profs || []).forEach((p) => { profMap[p.id] = p; });
      }
      rows = list.map((d) => ({ ...d, profiles: profMap[d.user_id] || null }));
    } else {
      return res.status(500).json({ error: error.message });
    }

    const enriched = rows.map((d) => ({
      ...d,
      membre: d.profiles || null,
      type_label: DEMANDE_TYPE_LABELS[d.type] || d.type,
      statut_label: DEMANDE_STATUT_LABELS[d.statut] || d.statut,
    }));

    res.json({
      demandes: enriched,
      canaux_communaute_actif: canauxEnabled,
      counts: {
        total: enriched.length,
        ouverte: enriched.filter((d) => d.statut === 'ouverte').length,
        en_cours: enriched.filter((d) => d.statut === 'en_cours').length,
        resolue: enriched.filter((d) => d.statut === 'resolue').length,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateAdminDemande(req, res) {
  try {
    const id = req.params.id;
    const { statut, reponse_admin } = req.body || {};

    if (statut !== undefined && !DEMANDE_STATUTS.includes(statut)) {
      return res.status(400).json({ error: 'Statut invalide (ouverte, en_cours, resolue).' });
    }

    const effectiveTenantId = req.tenantId || req.profile?.tenant_id || null;
    const now = new Date().toISOString();
    let updated = null;

    const patch = { updated_at: now, traite_par: req.user.id, traite_at: now };
    if (statut !== undefined) patch.statut = statut;
    if (reponse_admin !== undefined) patch.reponse_admin = String(reponse_admin || '').trim() || null;

    let q = supabaseAdmin.from('demandes_support').update(patch).eq('id', id);
    if (req.profile?.role !== 'super_admin' && effectiveTenantId) {
      q = q.eq('tenant_id', effectiveTenantId);
    }
    const { data, error } = await q.select('*').maybeSingle();

    if (!error && data) {
      updated = data;
    } else if (isMissingSchemaError(error)) {
      const settings = await getTenantSettings(effectiveTenantId);
      const list = Array.isArray(settings.member_demandes_support) ? [...settings.member_demandes_support] : [];
      const idx = list.findIndex((d) => d.id === id);
      if (idx < 0) return res.status(404).json({ error: 'Demande introuvable.' });
      updated = { ...list[idx], ...patch };
      list[idx] = updated;
      if (effectiveTenantId) {
        await supabaseAdmin
          .from('tenants')
          .update({ settings: { ...settings, member_demandes_support: list }, updated_at: now })
          .eq('id', effectiveTenantId);
      }
    } else if (!data) {
      return res.status(404).json({ error: 'Demande introuvable.' });
    } else {
      return res.status(400).json({ error: error.message });
    }

    // Notifier le membre de la mise à jour de sa demande
    if (updated?.user_id) {
      try {
        const stLabel = DEMANDE_STATUT_LABELS[updated.statut] || updated.statut;
        const notif = {
          user_id: updated.user_id,
          type: 'demande_support_maj',
          canal: 'Dashboard',
          message: `Votre demande « ${updated.sujet} » est passée au statut ${stLabel}${updated.reponse_admin ? ' — Une réponse de l\'équipe est disponible.' : '.'} [Lien: /dashboard/messages?tab=demandes]`,
        };
        await supabaseAdmin.from('notifications').insert(notif).catch(() => {});
        try { emitNotification(updated.user_id, notif); } catch (_) {}
      } catch (_) {}
    }

    await logActivity(supabaseAdmin, {
      tenantId: effectiveTenantId,
      actor: req.profile,
      action: 'changement_statut',
      entiteType: 'demande_support',
      entiteId: updated.id,
      details: `Demande « ${updated.sujet} » → ${DEMANDE_STATUT_LABELS[updated.statut] || updated.statut}`,
    }).catch(() => {});

    res.json({
      demande: {
        ...updated,
        type_label: DEMANDE_TYPE_LABELS[updated.type] || updated.type,
        statut_label: DEMANDE_STATUT_LABELS[updated.statut] || updated.statut,
      },
      message: 'Demande mise à jour.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  listConversations,
  createConversation,
  getConversation,
  listMessages,
  createMessage,
  markRead,
  getUnreadCount,
  listAdminMembers,
  listTeam,
  createAdminConversation,
  listAdminConversations,
  listMyDemandes,
  createMyDemande,
  listAdminDemandes,
  updateAdminDemande,
  isCommunityChannelsEnabled,
};
