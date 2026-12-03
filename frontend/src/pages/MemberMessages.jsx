import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { useSessionUser } from '../hooks/useSessionUser';
import { memberPortalApi, messagingApi } from '../services/api';
import { API_URL } from '../services/api/_core';
import PortalLayout from '../components/layout/PortalLayout';
import { io } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_API_URL || API_URL || 'http://localhost:5000';

const DEMANDE_TYPE_OPTIONS = [
  { value: 'probleme', label: 'Problème', icon: 'report_problem', cls: 'bg-red-50 text-red-700 border-red-200' },
  { value: 'facture', label: 'Facture', icon: 'receipt_long', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'materiel', label: 'Matériel', icon: 'devices', cls: 'bg-orange-50 text-[#c2410c] border-orange-200' },
  { value: 'autre', label: 'Autre', icon: 'help', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
];

const DEMANDE_STATUT_CONFIG = {
  ouverte: { label: 'Ouverte', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  en_cours: { label: 'En cours', cls: 'bg-[#f95d00]/10 text-[#c2410c] border-[#f95d00]/25' },
  resolue: { label: 'Résolue', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

function getRelativeTime(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  const diffH = Math.floor(diffMin / 60);
  const diffD = Math.floor(diffH / 24);
  if (diffMin < 1) return "à l'instant";
  if (diffMin < 60) return `il y a ${diffMin} min`;
  if (diffH < 24) return `il y a ${diffH} h`;
  if (diffD < 7) return `il y a ${diffD} j`;
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function getDateLabel(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date >= today) return "Aujourd'hui";
  if (date >= yesterday) return 'Hier';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function getNotifIcon(type = '') {
  if (type.includes('formation') || type.includes('inscription')) return 'school';
  if (type.includes('reservation') || type.includes('session')) return 'calendar_month';
  if (type.includes('payment') || type.includes('paiement') || type.includes('facture')) return 'receipt_long';
  if (type.includes('demande')) return 'support_agent';
  if (type.includes('message')) return 'chat';
  if (type.includes('abonnement')) return 'card_membership';
  return 'notifications';
}

function resolveNotificationTarget(n, role) {
  if (n?.target_url) return n.target_url;
  const type = String(n?.type || '').toLowerCase();
  const isAdmin = ['super_admin', 'admin', 'staff'].includes(role);
  const isTrainer = role === 'formateur';
  if (type.includes('demande')) return isAdmin ? '/admin/messages?tab=demandes' : '/dashboard/messages?tab=demandes';
  if (type.includes('reservation') || type.includes('session')) return isAdmin ? '/admin/reservations' : '/dashboard/bookings';
  if (type.includes('paiement') || type.includes('payment') || type.includes('facture')) {
    return isAdmin ? '/admin/payments' : isTrainer ? '/trainer/payments' : '/member/payments';
  }
  if (type.includes('formation') || type.includes('inscription')) {
    return isTrainer ? '/trainer/formations' : isAdmin ? '/admin/formations' : '/dashboard/formations';
  }
  if (type.includes('abonnement')) return isAdmin ? '/admin/abonnements?tab=demandes' : '/dashboard/abonnement';
  if (type.includes('message')) return isAdmin ? '/admin/messages' : isTrainer ? '/trainer/messages' : '/dashboard/messages?tab=messages';
  return isAdmin ? '/admin/dashboard' : isTrainer ? '/trainer-dashboard' : '/dashboard';
}

function ConversationItem({ conv, isActive, onClick }) {
  const isCommunity = conv.type === 'group' || /canal/i.test(conv.title || '');
  const lastMsg = conv.last_message;
  let senderLabel = '';
  if (lastMsg) {
    if (lastMsg.sender_id === conv.currentUserId) senderLabel = 'Vous';
    else if (lastMsg.profiles?.prenom) senderLabel = lastMsg.profiles.prenom;
    else senderLabel = isCommunity ? 'Membre' : 'Équipe';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left flex items-start gap-3 p-3.5 rounded-2xl transition-all cursor-pointer ${
        isActive
          ? 'bg-[#f95d00]/8 border-2 border-[#f95d00]/35 shadow-xs'
          : 'bg-white dark:bg-[#1a1917] border border-outline-variant/15 hover:border-[#f95d00]/30'
      }`}
    >
      <div
        className="flex items-center justify-center w-10 h-10 rounded-xl shrink-0"
        style={{
          background: isCommunity
            ? 'linear-gradient(135deg, #f95d00, #ff7a28)'
            : 'linear-gradient(135deg, #100f0d, #2b2926)',
        }}
      >
        <span className="material-symbols-outlined text-white" style={{ fontSize: 20 }}>
          {isCommunity ? 'groups' : 'headset_mic'}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <span className="text-sm font-semibold text-primary truncate font-sora">
            {conv.title}
          </span>
          {lastMsg && <span className="text-xs text-on-surface-variant shrink-0">{getRelativeTime(lastMsg.created_at)}</span>}
        </div>
        {isCommunity && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#c2410c] bg-orange-50 px-2 py-0.5 rounded-full mb-1">
            Canal communauté
          </span>
        )}
        {lastMsg ? (
          <p className={`text-xs truncate ${conv.unread_count > 0 ? 'text-primary font-semibold' : 'text-on-surface-variant'}`}>
            {senderLabel && <span className="font-semibold">{senderLabel} : </span>}{lastMsg.content}
          </p>
        ) : (
          <p className="text-xs text-on-surface-variant italic">Aucun message pour le moment</p>
        )}
      </div>
      {conv.unread_count > 0 && (
        <span className="flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-bold text-white shrink-0 mt-1 bg-[#f95d00]">
          {conv.unread_count > 99 ? '99+' : conv.unread_count}
        </span>
      )}
    </button>
  );
}

function MessageBubble({ msg, isOwn, showSender }) {
  const senderName = msg.profiles ? `${msg.profiles.prenom || ''} ${msg.profiles.nom || ''}`.trim() || 'Utilisateur' : 'Utilisateur';
  const isAdmin = msg.profiles?.role && ['super_admin', 'admin', 'staff'].includes(msg.profiles.role);

  return (
    <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} mb-3`}>
      {showSender && !isOwn && (
        <div className="flex items-center gap-1.5 mb-1 ml-1">
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white"
            style={{ background: isAdmin ? 'linear-gradient(135deg, #f95d00, #ff7a28)' : 'linear-gradient(135deg, #1a7a5a, #10b981)' }}
          >
            {senderName.charAt(0).toUpperCase()}
          </div>
          <span className="text-xs font-semibold text-on-surface-variant">{senderName}</span>
          {isAdmin && (
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#f95d00]/10 text-[#c2410c]">Équipe</span>
          )}
        </div>
      )}
      <div
        className={`max-w-[82%] sm:max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words ${
          isOwn
            ? 'text-white rounded-br-md'
            : 'bg-white dark:bg-[#1a1917] border border-outline-variant/15 text-on-surface rounded-bl-md shadow-xs'
        }`}
        style={isOwn ? { background: 'linear-gradient(135deg, #f95d00, #ff7a28)' } : undefined}
      >
        {msg.content}
      </div>
      <span className="text-xs text-on-surface-variant mt-0.5 mx-2">
        {new Date(msg.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        {msg._sending && ' …'}
      </span>
    </div>
  );
}

export default function MemberMessages({ session }) {
  const { userId, email, metadata } = useSessionUser(session);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [profile] = useState(() =>
    userId ? { id: userId, email, role: metadata.role || 'member', ...metadata } : null
  );

  // Onglet actif : 'tous' (par défaut) | 'notifications' | 'messages' | 'demandes' | 'canaux'
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(() =>
    ['tous', 'notifications', 'messages', 'demandes', 'canaux'].includes(requestedTab) ? requestedTab : 'tous'
  );

  // Données messagerie
  const [team, setTeam] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [canauxEnabled, setCanauxEnabled] = useState(false);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [showMobileChat, setShowMobileChat] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  // Données notifications
  const [notifications, setNotifications] = useState([]);
  const [notifOnlyUnread, setNotifOnlyUnread] = useState(false);

  // Données demandes support (tickets)
  const [demandes, setDemandes] = useState([]);
  const [demandeStatutFilter, setDemandeStatutFilter] = useState('all');

  // Modales actions rapides
  const [showNewDemandeModal, setShowNewDemandeModal] = useState(false);
  const [demandeForm, setDemandeForm] = useState({ type: 'probleme', sujet: '', description: '' });
  const [submittingDemande, setSubmittingDemande] = useState(false);

  const [showNewMessageModal, setShowNewMessageModal] = useState(false);
  const [newConvSubject, setNewConvSubject] = useState('');
  const [newConvFirstMsg, setNewConvFirstMsg] = useState('');
  const [creatingMsg, setCreatingMsg] = useState(false);

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const messagesEndRef = useRef(null);
  const socketRef = useRef(null);
  const inputRef = useRef(null);
  const activeConvRef = useRef(null);
  const profileRef = useRef(null);
  const joinedRooms = useRef(new Set());

  useEffect(() => { profileRef.current = profile; }, [profile]);
  useEffect(() => { activeConvRef.current = activeConv; }, [activeConv]);

  useEffect(() => {
    if (requestedTab && ['tous', 'notifications', 'messages', 'demandes', 'canaux'].includes(requestedTab)) {
      if (requestedTab === 'canaux' && !canauxEnabled) return;
      setActiveTab(requestedTab);
    }
  }, [requestedTab, canauxEnabled]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(''), 4000);
    return () => clearTimeout(t);
  }, [feedback]);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    setShowMobileChat(false);
    setSearchParams(tabId === 'tous' ? {} : { tab: tabId });
  };

  const loadAllData = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const [convData, notifData, demData, teamRes] = await Promise.all([
        messagingApi.getConversations().catch(() => ({ conversations: [], canaux_communaute_actif: false })),
        memberPortalApi.getNotifications({ limit: 50 }).catch(() => ({ notifications: [] })),
        messagingApi.getMyDemandes().catch(() => ({ demandes: [] })),
        (async () => {
          try {
            const token = (await supabase.auth.getSession()).data.session?.access_token;
            const res = await fetch(`${SOCKET_URL}/api/conversations/team`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            return await res.json();
          } catch (_) {
            return { team: [] };
          }
        })(),
      ]);

      const enabled = convData?.canaux_communaute_actif === true;
      setCanauxEnabled(enabled);
      setConversations((convData?.conversations || []).map((c) => ({ ...c, currentUserId: profile.id })));
      setNotifications(notifData?.notifications || notifData?.data?.notifications || []);
      setDemandes(demData?.demandes || []);
      setTeam(teamRes?.team || []);
    } catch (err) {
      setErrorMsg(err.message || 'Erreur lors du chargement de la messagerie.');
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Socket temps réel pour les messages
  useEffect(() => {
    if (!profile?.id) return;
    const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 1000 });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join:user', profile.id);
      joinedRooms.current.clear();
      joinedRooms.current.add(`user:${profile.id}`);
    });

    socket.on('message:received', ({ conversation_id, message }) => {
      const active = activeConvRef.current;
      if (active?.id === conversation_id) {
        setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, { ...message, _sending: false }]));
      }
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversation_id
            ? {
                ...c,
                last_message: { id: message.id, content: message.content, sender_id: message.sender_id, created_at: message.created_at },
                unread_count: active?.id === conversation_id ? 0 : (c.unread_count || 0) + (message.sender_id !== profileRef.current?.id ? 1 : 0),
                currentUserId: profileRef.current?.id,
              }
            : c
        )
      );
    });

    socket.on('conversation:update', ({ conversation_id, last_message, title }) => {
      setConversations((prev) => {
        const exists = prev.find((c) => c.id === conversation_id);
        if (exists) return prev.map((c) => (c.id === conversation_id ? { ...c, last_message } : c));
        return [{ id: conversation_id, title: title || 'Discussion', type: 'support', last_message, unread_count: 1, currentUserId: profileRef.current?.id }, ...prev];
      });
    });

    return () => { socket.disconnect(); };
  }, [profile?.id]);

  const joinConversation = useCallback((convId) => {
    if (socketRef.current && !joinedRooms.current.has(`conv:${convId}`)) {
      socketRef.current.emit('join:conversation', convId);
      joinedRooms.current.add(`conv:${convId}`);
    }
  }, []);

  const selectConversation = useCallback(async (conv) => {
    setActiveConv(conv);
    setShowMobileChat(true);
    setMessages([]);
    joinConversation(conv.id);

    try {
      const data = await messagingApi.getMessages(conv.id, { limit: 100 });
      setMessages((data.messages || []).reverse().map((m) => ({ ...m, _sending: false })));
      await messagingApi.markAsRead(conv.id).catch(() => {});
      setConversations((prev) => prev.map((c) => (c.id === conv.id ? { ...c, unread_count: 0, currentUserId: profile?.id } : c)));
    } catch (_) {}
  }, [profile?.id, joinConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async () => {
    if (!newMessage.trim() || !activeConv || sending) return;
    const content = newMessage.trim();
    const tempId = `temp-${Date.now()}`;
    const now = new Date().toISOString();
    const optimisticMsg = {
      id: tempId,
      conversation_id: activeConv.id,
      sender_id: profile.id,
      content,
      created_at: now,
      profiles: { id: profile.id, nom: profile.nom, prenom: profile.prenom, role: profile.role },
      _sending: true,
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setNewMessage('');
    setSending(true);
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConv.id ? { ...c, last_message: { id: tempId, content, sender_id: profile.id, created_at: now } } : c))
    );

    try {
      const data = await messagingApi.sendMessage(activeConv.id, content);
      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...data.message, _sending: false } : m)));
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConv.id ? { ...c, last_message: { id: data.message.id, content, sender_id: profile.id, created_at: data.message.created_at } } : c))
        );
      }
    } catch (err) {
      setErrorMsg(err.message || "Impossible d'envoyer le message.");
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setNewMessage(content);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleCreateNewMessage = async (e) => {
    e.preventDefault();
    if (!newConvFirstMsg.trim()) return;
    setCreatingMsg(true);
    setErrorMsg('');
    try {
      const title = newConvSubject.trim() || 'Équipe de l\'établissement';
      const created = await messagingApi.createConversation({ title, type: 'support' });
      const conv = created?.conversation;
      if (conv?.id) {
        const sent = await messagingApi.sendMessage(conv.id, newConvFirstMsg.trim());
        const hydrated = {
          ...conv,
          currentUserId: profile.id,
          last_message: sent?.message || { content: newConvFirstMsg.trim(), sender_id: profile.id, created_at: new Date().toISOString() },
          unread_count: 0,
        };
        setConversations((prev) => [hydrated, ...prev]);
        setShowNewMessageModal(false);
        setNewConvSubject('');
        setNewConvFirstMsg('');
        switchTab('messages');
        await selectConversation(hydrated);
        setFeedback('Message envoyé à l\'équipe de l\'établissement.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Impossible de démarrer la discussion.');
    } finally {
      setCreatingMsg(false);
    }
  };

  const handleCreateDemande = async (e) => {
    e.preventDefault();
    if (!demandeForm.sujet.trim() || !demandeForm.description.trim()) return;
    setSubmittingDemande(true);
    setErrorMsg('');
    try {
      const res = await messagingApi.createDemande(demandeForm);
      if (res?.demande) {
        setDemandes((prev) => [res.demande, ...prev]);
      }
      setShowNewDemandeModal(false);
      setDemandeForm({ type: 'probleme', sujet: '', description: '' });
      switchTab('demandes');
      setFeedback(res?.message || 'Demande transmise à l\'équipe.');
    } catch (err) {
      setErrorMsg(err.message || 'Impossible de créer la demande.');
    } finally {
      setSubmittingDemande(false);
    }
  };

  const handleMarkNotifRead = async (notif, shouldNavigate = false) => {
    if (!notif.lu) {
      try {
        await memberPortalApi.markNotificationRead(notif.id);
        setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, lu: true } : n)));
      } catch (_) {}
    }
    if (shouldNavigate) {
      const target = resolveNotificationTarget(notif, profile?.role);
      if (target.startsWith('/dashboard/messages?tab=')) {
        const tabParam = new URLSearchParams(target.split('?')[1]).get('tab');
        if (tabParam) switchTab(tabParam);
      } else {
        navigate(target);
      }
    }
  };

  const handleMarkAllNotifsRead = async () => {
    try {
      await memberPortalApi.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, lu: true })));
      setFeedback('Toutes les notifications ont été marquées comme lues.');
    } catch (err) {
      setErrorMsg(err.message || 'Erreur lors de la mise à jour.');
    }
  };

  // Séparation discussions directes vs canaux communautaires
  const directConversations = useMemo(
    () => conversations.filter((c) => !(c.type === 'group' || /canal/i.test(c.title || ''))),
    [conversations]
  );
  const channelConversations = useMemo(
    () => conversations.filter((c) => c.type === 'group' || /canal/i.test(c.title || '')),
    [conversations]
  );

  const displayedConversations = useMemo(() => {
    const base = activeTab === 'canaux' ? channelConversations : directConversations;
    if (!searchFilter.trim()) return base;
    const q = searchFilter.toLowerCase();
    return base.filter((c) => (c.title || '').toLowerCase().includes(q));
  }, [activeTab, channelConversations, directConversations, searchFilter]);

  const unreadNotifCount = notifications.filter((n) => !n.lu).length;
  const unreadDirectCount = directConversations.reduce((s, c) => s + (c.unread_count || 0), 0);
  const openDemandesCount = demandes.filter((d) => d.statut !== 'resolue').length;
  const unreadChannelsCount = channelConversations.reduce((s, c) => s + (c.unread_count || 0), 0);

  const visibleNotifs = useMemo(
    () => (notifOnlyUnread ? notifications.filter((n) => !n.lu) : notifications),
    [notifications, notifOnlyUnread]
  );

  const visibleDemandes = useMemo(
    () => (demandeStatutFilter === 'all' ? demandes : demandes.filter((d) => d.statut === demandeStatutFilter)),
    [demandes, demandeStatutFilter]
  );

  // Flux unifié "Tous" trié chronologiquement (Notifications + Messages + Demandes)
  const unifiedFeed = useMemo(() => {
    const items = [];
    notifications.forEach((n) => {
      items.push({
        id: `notif-${n.id}`,
        kind: 'notification',
        date: n.created_at,
        unread: !n.lu,
        title: n.title || 'Notification',
        body: n.message,
        raw: n,
      });
    });
    directConversations.forEach((c) => {
      items.push({
        id: `conv-${c.id}`,
        kind: 'message',
        date: c.last_message?.created_at || c.updated_at || c.created_at,
        unread: (c.unread_count || 0) > 0,
        title: c.title || 'Équipe de l\'établissement',
        body: c.last_message?.content || 'Discussion ouverte avec l\'équipe',
        raw: c,
      });
    });
    demandes.forEach((d) => {
      items.push({
        id: `dem-${d.id}`,
        kind: 'demande',
        date: d.updated_at || d.created_at,
        unread: d.statut === 'ouverte' || d.statut === 'en_cours',
        title: d.sujet,
        body: d.reponse_admin ? `Réponse de l'équipe : ${d.reponse_admin}` : d.description,
        raw: d,
      });
    });
    return items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  }, [notifications, directConversations, demandes]);

  const tabs = useMemo(() => {
    const base = [
      { id: 'tous', label: 'Tous', icon: 'inbox', badge: unreadNotifCount + unreadDirectCount + openDemandesCount },
      { id: 'notifications', label: 'Notifications', icon: 'notifications', badge: unreadNotifCount },
      { id: 'messages', label: 'Messages', icon: 'chat', badge: unreadDirectCount },
      { id: 'demandes', label: 'Demandes', icon: 'support_agent', badge: openDemandesCount },
    ];
    // RM-31 : Canaux masqué par défaut sauf si activé par l'établissement
    if (canauxEnabled) {
      base.push({ id: 'canaux', label: 'Canaux', icon: 'groups', badge: unreadChannelsCount });
    }
    return base;
  }, [canauxEnabled, unreadNotifCount, unreadDirectCount, openDemandesCount, unreadChannelsCount]);

  const teamLabel = team.map((t) => `${t.prenom || ''} ${t.nom || ''}`.trim()).filter(Boolean).join(', ');

  return (
    <PortalLayout profile={profile} onLogout={() => supabase.auth.signOut()}>
      <div className="max-w-6xl mx-auto overflow-x-hidden space-y-5 pb-6">
        {/* En-tête + boutons Nouveau message & Nouvelle demande */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-sora font-bold text-2xl sm:text-3xl text-primary">Messages &amp; Demandes</h1>
            <p className="text-sm text-on-surface-variant mt-0.5">
              Notifications, échanges directs avec l&apos;équipe et suivi de vos demandes support.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewMessageModal(true)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#f95d00]/35 bg-[#f95d00]/8 text-[#c2410c] dark:text-[#ffb07c] text-xs font-bold hover:bg-[#f95d00]/15 transition cursor-pointer"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 17 }}>edit_square</span>
              <span>Nouveau message</span>
            </button>
            <button
              type="button"
              onClick={() => setShowNewDemandeModal(true)}
              style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs hover:opacity-95 transition cursor-pointer"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 17 }}>add_circle</span>
              <span>Nouvelle demande</span>
            </button>
          </div>
        </div>

        {/* Alertes */}
        {feedback && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center gap-2">
            <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>check_circle</span>
            <span>{feedback}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>error</span>
              <span>{errorMsg}</span>
            </div>
            <button type="button" onClick={() => setErrorMsg('')} className="text-red-500 cursor-pointer">
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
            </button>
          </div>
        )}

        {/* Onglets unifiés RM-31 */}
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                style={isActive ? { backgroundColor: '#f95d00', color: '#ffffff' } : undefined}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  isActive
                    ? 'shadow-xs'
                    : 'bg-white dark:bg-[#1a1917] border border-outline-variant/20 text-on-surface-variant hover:border-[#f95d00]/40'
                }`}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>{t.icon}</span>
                <span>{t.label}</span>
                {t.badge > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold inline-flex items-center justify-center ${
                      isActive ? 'bg-white/25 text-white' : 'bg-[#f95d00] text-white'
                    }`}
                  >
                    {t.badge > 99 ? '99+' : t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* CONTENU PRINCIPAL */}
        {loading ? (
          <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-12 text-center">
            <span className="material-symbols-outlined animate-spin text-[#f95d00]" style={{ fontSize: 30 }}>progress_activity</span>
            <p className="text-sm text-on-surface-variant mt-2">Chargement de vos échanges…</p>
          </div>
        ) : activeTab === 'tous' ? (
          /* ══ ONGLET TOUS (défaut) ══ */
          <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-4 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-variant/15">
              <p className="text-sm font-bold text-primary">Flux unifié ({unifiedFeed.length})</p>
              {unreadNotifCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllNotifsRead}
                  className="text-xs font-bold text-[#f95d00] hover:underline cursor-pointer"
                >
                  Tout marquer comme lu
                </button>
              )}
            </div>
            {unifiedFeed.length === 0 ? (
              <div className="py-12 text-center text-sm text-on-surface-variant">
                Aucune notification, discussion ni demande pour le moment.
              </div>
            ) : (
              <div className="space-y-2.5">
                {unifiedFeed.map((item) => {
                  const badgeCfg =
                    item.kind === 'notification'
                      ? { label: 'Notification', icon: getNotifIcon(item.raw.type), cls: 'bg-orange-50 text-[#c2410c] border-orange-200' }
                      : item.kind === 'demande'
                        ? { label: `Demande · ${DEMANDE_STATUT_CONFIG[item.raw.statut]?.label || item.raw.statut}`, icon: 'support_agent', cls: DEMANDE_STATUT_CONFIG[item.raw.statut]?.cls || 'bg-amber-50 text-amber-800 border-amber-200' }
                        : { label: 'Message', icon: 'chat', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.kind === 'notification') handleMarkNotifRead(item.raw, true);
                        else if (item.kind === 'demande') switchTab('demandes');
                        else {
                          switchTab('messages');
                          selectConversation(item.raw);
                        }
                      }}
                      className={`w-full text-left flex items-start gap-3 p-3.5 rounded-2xl border transition cursor-pointer ${
                        item.unread
                          ? 'bg-[#f95d00]/[0.04] border-[#f95d00]/25 hover:border-[#f95d00]/50'
                          : 'bg-surface-container-low/30 border-outline-variant/15 hover:border-[#f95d00]/30'
                      }`}
                    >
                      <span className="w-10 h-10 rounded-xl bg-[#f95d00]/10 text-[#f95d00] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{badgeCfg.icon}</span>
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${badgeCfg.cls}`}>
                              {badgeCfg.label}
                            </span>
                            {item.unread && <span className="w-2 h-2 rounded-full bg-[#f95d00] shrink-0" />}
                          </div>
                          <span className="text-xs text-on-surface-variant shrink-0">{getRelativeTime(item.date)}</span>
                        </div>
                        <p className="text-sm font-bold text-primary truncate">{item.title}</p>
                        <p className="text-xs text-on-surface-variant line-clamp-2 mt-0.5">{item.body}</p>
                      </div>
                      <span className="material-symbols-outlined text-on-surface-variant/60 shrink-0 self-center" style={{ fontSize: 18 }}>
                        chevron_right
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'notifications' ? (
          /* ══ ONGLET NOTIFICATIONS ══ */
          <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/15">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNotifOnlyUnread(false)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    !notifOnlyUnread ? 'bg-[#f95d00] text-white border-[#f95d00]' : 'border-outline-variant/25 text-on-surface-variant'
                  }`}
                >
                  Toutes ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNotifOnlyUnread(true)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    notifOnlyUnread ? 'bg-[#f95d00] text-white border-[#f95d00]' : 'border-outline-variant/25 text-on-surface-variant'
                  }`}
                >
                  Non lues ({unreadNotifCount})
                </button>
              </div>
              {unreadNotifCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllNotifsRead}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#f95d00]/30 text-xs font-bold text-[#c2410c] hover:bg-[#f95d00]/10 cursor-pointer"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>done_all</span>
                  Tout marquer comme lu
                </button>
              )}
            </div>

            {visibleNotifs.length === 0 ? (
              <div className="py-12 text-center text-sm text-on-surface-variant">
                {notifOnlyUnread ? 'Toutes vos notifications sont lues.' : 'Aucune notification pour le moment.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleNotifs.map((n) => (
                  <div
                    key={n.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border transition ${
                      n.lu
                        ? 'bg-surface-container-low/25 border-outline-variant/15'
                        : 'bg-[#f95d00]/[0.04] border-[#f95d00]/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleMarkNotifRead(n, true)}
                      className="flex-1 text-left flex items-start gap-3 min-w-0 cursor-pointer"
                    >
                      <span className="w-10 h-10 rounded-xl bg-[#f95d00]/10 text-[#f95d00] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{getNotifIcon(n.type)}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className={`text-sm ${n.lu ? 'font-medium text-primary' : 'font-bold text-primary'} break-words`}>
                            {n.title || n.message}
                          </p>
                          {!n.lu && <span className="w-2 h-2 rounded-full bg-[#f95d00] shrink-0" />}
                        </div>
                        {n.title && n.message && (
                          <p className="text-xs text-on-surface-variant mt-0.5 break-words">{n.message}</p>
                        )}
                        <p className="text-xs text-on-surface-variant/80 mt-1">{getRelativeTime(n.created_at)}</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {!n.lu && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotifRead(n, false)}
                          className="px-2.5 py-1.5 rounded-lg border border-outline-variant/25 text-xs font-semibold text-on-surface-variant hover:border-[#f95d00] hover:text-[#f95d00] cursor-pointer"
                        >
                          Marquer lu
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleMarkNotifRead(n, true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#f95d00]/10 text-[#c2410c] text-xs font-bold hover:bg-[#f95d00]/20 cursor-pointer"
                      >
                        Ouvrir
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }}>arrow_forward</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === 'demandes' ? (
          /* ══ ONGLET DEMANDES (Tickets support RM-31) ══ */
          <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-variant/15">
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'all', label: `Toutes (${demandes.length})` },
                  { key: 'ouverte', label: 'Ouverte' },
                  { key: 'en_cours', label: 'En cours' },
                  { key: 'resolue', label: 'Résolue' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setDemandeStatutFilter(f.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                      demandeStatutFilter === f.key
                        ? 'bg-[#f95d00] text-white border-[#f95d00]'
                        : 'border-outline-variant/25 text-on-surface-variant'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowNewDemandeModal(true)}
                style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>add</span>
                Nouvelle demande
              </button>
            </div>

            {visibleDemandes.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <span className="material-symbols-outlined text-on-surface-variant/40" style={{ fontSize: 40 }}>support_agent</span>
                <p className="text-sm font-semibold text-primary">Aucune demande support enregistrée</p>
                <p className="text-xs text-on-surface-variant">
                  Signalez un problème technique, une question de facture ou un besoin matériel.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleDemandes.map((d) => {
                  const typeCfg = DEMANDE_TYPE_OPTIONS.find((t) => t.value === d.type) || DEMANDE_TYPE_OPTIONS[3];
                  const stCfg = DEMANDE_STATUT_CONFIG[d.statut] || DEMANDE_STATUT_CONFIG.ouverte;
                  return (
                    <div
                      key={d.id}
                      className="rounded-2xl border border-outline-variant/20 bg-surface-container-low/25 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${typeCfg.cls}`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>{typeCfg.icon}</span>
                            {typeCfg.label}
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${stCfg.cls}`}>
                            {stCfg.label}
                          </span>
                        </div>
                        <span className="text-xs text-on-surface-variant">{getRelativeTime(d.created_at)}</span>
                      </div>
                      <h3 className="font-sora font-bold text-primary text-sm">{d.sujet}</h3>
                      <p className="text-xs text-on-surface-variant whitespace-pre-line">{d.description}</p>
                      {d.reponse_admin && (
                        <div className="p-3 rounded-xl bg-[#fff3eb] dark:bg-[#f95d00]/10 border border-[#f95d00]/25 text-xs">
                          <p className="font-bold text-[#c2410c] dark:text-[#ffb07c] mb-1">Réponse de l&apos;établissement</p>
                          <p className="text-primary whitespace-pre-line">{d.reponse_admin}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ══ ONGLETS MESSAGES (direct) & CANAUX (si activé) ══ */
          <div className="flex rounded-3xl overflow-hidden border border-outline-variant/15 bg-white dark:bg-[#1a1917] shadow-xs" style={{ height: 'calc(100dvh - 280px)', minHeight: '440px' }}>
            {/* Colonne liste */}
            <div className={`w-full md:w-[320px] shrink-0 border-r border-outline-variant/15 flex flex-col bg-surface-container-low/20 ${showMobileChat ? 'hidden md:flex' : 'flex'}`}>
              <div className="p-3 border-b border-outline-variant/15">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant/60" style={{ fontSize: 18 }}>search</span>
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder={activeTab === 'canaux' ? 'Rechercher un canal…' : 'Rechercher une discussion…'}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#141311] border border-outline-variant/20 text-xs text-primary focus:outline-none focus:border-[#f95d00]"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {displayedConversations.length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <span className="material-symbols-outlined text-on-surface-variant/40" style={{ fontSize: 38 }}>forum</span>
                    <p className="text-xs text-on-surface-variant">
                      {activeTab === 'canaux' ? 'Aucun canal communautaire actif.' : 'Aucune discussion directe pour le moment.'}
                    </p>
                    {activeTab === 'messages' && (
                      <button
                        type="button"
                        onClick={() => setShowNewMessageModal(true)}
                        style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Écrire à l&apos;équipe
                      </button>
                    )}
                  </div>
                ) : (
                  displayedConversations.map((conv) => (
                    <ConversationItem
                      key={conv.id}
                      conv={{ ...conv, currentUserId: profile?.id }}
                      isActive={activeConv?.id === conv.id}
                      onClick={() => selectConversation(conv)}
                    />
                  ))
                )}
              </div>
            </div>

            {/* Colonne fil de chat */}
            <div className={`flex-1 flex flex-col min-w-0 bg-white dark:bg-[#1a1917] ${showMobileChat ? 'flex' : 'hidden md:flex'}`}>
              {!activeConv ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <span className="w-16 h-16 rounded-2xl bg-[#f95d00]/10 text-[#f95d00] flex items-center justify-center">
                    <span className="material-symbols-outlined" style={{ fontSize: 32 }}>forum</span>
                  </span>
                  <p className="font-sora font-bold text-primary text-sm">
                    {activeTab === 'canaux' ? 'Sélectionnez un canal communautaire' : 'Sélectionnez une conversation'}
                  </p>
                  <p className="text-xs text-on-surface-variant max-w-xs">
                    {activeTab === 'canaux'
                      ? 'Échangez avec les membres de votre espace de coworking.'
                      : 'Discutez en direct avec l\'équipe de l\'établissement ou démarrez un nouveau message.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3 px-4 py-3.5 border-b border-outline-variant/15">
                    <button
                      type="button"
                      onClick={() => setShowMobileChat(false)}
                      className="md:hidden w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface-container cursor-pointer"
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 20 }}>arrow_back</span>
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="font-sora font-bold text-sm text-primary truncate">{activeConv.title}</p>
                      <p className="text-xs text-on-surface-variant truncate">
                        {activeConv.type === 'group' ? 'Canal communautaire activé par l\'établissement' : (teamLabel || 'Équipe de l\'établissement')}
                      </p>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto px-4 py-4 bg-surface-container-low/30">
                    {messages.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-on-surface-variant">
                        Aucun message dans cette discussion. Envoyez le premier message ci-dessous.
                      </div>
                    ) : (
                      <>
                        {messages.map((msg, idx) => {
                          const isOwn = msg.sender_id === profile?.id;
                          const prevMsg = messages[idx - 1];
                          const showSender = !prevMsg || prevMsg.sender_id !== msg.sender_id;
                          const showDate = !prevMsg || getDateLabel(msg.created_at) !== getDateLabel(prevMsg.created_at);
                          return (
                            <React.Fragment key={msg.id}>
                              {showDate && (
                                <div className="flex items-center justify-center my-3">
                                  <span className="text-xs font-semibold text-on-surface-variant px-3 py-1 rounded-full bg-white dark:bg-[#1a1917] border border-outline-variant/15">
                                    {getDateLabel(msg.created_at)}
                                  </span>
                                </div>
                              )}
                              <MessageBubble msg={msg} isOwn={isOwn} showSender={showSender} />
                            </React.Fragment>
                          );
                        })}
                        <div ref={messagesEndRef} />
                      </>
                    )}
                  </div>
                  <div className="px-4 py-3 border-t border-outline-variant/15 bg-white dark:bg-[#1a1917]">
                    <div className="flex items-end gap-2">
                      <textarea
                        ref={inputRef}
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                        placeholder="Écrivez votre message…"
                        rows={1}
                        className="flex-1 px-4 py-2.5 rounded-2xl bg-surface-container-low border border-outline-variant/20 text-sm text-primary focus:outline-none focus:border-[#f95d00] resize-none"
                      />
                      <button
                        type="button"
                        onClick={handleSendMessage}
                        disabled={!newMessage.trim() || sending}
                        style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                        className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 disabled:opacity-40 cursor-pointer"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>send</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Modale Nouveau message ── */}
      {showNewMessageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form onSubmit={handleCreateNewMessage} className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/20 w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-sora font-bold text-lg text-primary">Nouveau message à l&apos;équipe</h2>
              <button type="button" onClick={() => setShowNewMessageModal(false)} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container cursor-pointer">
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1">Objet (optionnel)</label>
              <input
                type="text"
                value={newConvSubject}
                onChange={(e) => setNewConvSubject(e.target.value)}
                placeholder="Ex : Question sur ma réservation de demain"
                className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/30 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1">Message *</label>
              <textarea
                required
                rows={4}
                value={newConvFirstMsg}
                onChange={(e) => setNewConvFirstMsg(e.target.value)}
                placeholder="Écrivez votre message pour l'équipe de l'établissement…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/30 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewMessageModal(false)} className="px-4 py-2 rounded-xl border border-outline-variant/30 text-xs font-bold cursor-pointer">
                Annuler
              </button>
              <button
                type="submit"
                disabled={creatingMsg || !newConvFirstMsg.trim()}
                style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                className="px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {creatingMsg ? 'Envoi…' : 'Envoyer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Modale Nouvelle demande (Ticket support RM-31) ── */}
      {showNewDemandeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form onSubmit={handleCreateDemande} className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/20 w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-sora font-bold text-lg text-primary">Nouvelle demande support</h2>
              <button type="button" onClick={() => setShowNewDemandeModal(false)} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container cursor-pointer">
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1.5">Type de demande *</label>
              <div className="grid grid-cols-2 gap-2">
                {DEMANDE_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDemandeForm((f) => ({ ...f, type: opt.value }))}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      demandeForm.type === opt.value
                        ? 'border-[#f95d00] bg-[#f95d00]/10 text-[#c2410c]'
                        : 'border-outline-variant/25 text-on-surface-variant'
                    }`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{opt.icon}</span>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1">Sujet *</label>
              <input
                required
                minLength={3}
                value={demandeForm.sujet}
                onChange={(e) => setDemandeForm((f) => ({ ...f, sujet: e.target.value }))}
                placeholder="Ex : Vidéoprojecteur salle B, demande de facture…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/30 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1">Description détaillée *</label>
              <textarea
                required
                minLength={5}
                rows={4}
                value={demandeForm.description}
                onChange={(e) => setDemandeForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Précisez votre besoin afin que l'équipe puisse vous répondre rapidement…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/30 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewDemandeModal(false)} className="px-4 py-2 rounded-xl border border-outline-variant/30 text-xs font-bold cursor-pointer">
                Annuler
              </button>
              <button
                type="submit"
                disabled={submittingDemande || !demandeForm.sujet.trim() || !demandeForm.description.trim()}
                style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                className="px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {submittingDemande ? 'Envoi…' : 'Soumettre la demande'}
              </button>
            </div>
          </form>
        </div>
      )}
    </PortalLayout>
  );
}
