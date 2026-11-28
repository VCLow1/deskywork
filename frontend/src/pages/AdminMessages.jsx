import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { useSessionUser } from '../hooks/useSessionUser';
import { messagingApi, tenantAdminApi } from '../services/api';
import PortalLayout from '../components/layout/PortalLayout';
import { formatDateDMY, formatTime24h } from '../utils/format';
import { io } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const DEMANDE_TYPE_LABELS = {
  probleme: 'Problème',
  facture: 'Facture',
  materiel: 'Matériel',
  autre: 'Autre',
};

const DEMANDE_STATUT_BADGES = {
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
  if (diffMin < 60) return `${diffMin} min`;
  if (diffH < 24) return `${diffH}h`;
  if (diffD < 7) return `${diffD}j`;
  return formatDateDMY(dateStr);
}

function getDateLabel(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date >= today) return "Aujourd'hui";
  if (date >= yesterday) return 'Hier';
  return formatDateDMY(dateStr);
}

function ConversationItem({ conv, isActive, onClick }) {
  const isCommunity = conv.type === 'group' || /canal/i.test(conv.title || '');
  const memberName = isCommunity
    ? conv.title
    : (conv.member ? `${conv.member.prenom || ''} ${conv.member.nom || ''}`.trim() : conv.title);
  const lastMsg = conv.last_message;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left flex items-start gap-3 p-3.5 rounded-2xl transition-all duration-200 cursor-pointer ${
        isActive
          ? 'bg-[#f95d00]/8 border-2 border-[#f95d00]/30 shadow-xs'
          : 'bg-white border border-outline-variant/15 hover:border-[#f95d00]/30'
      }`}
    >
      <div
        className="flex items-center justify-center w-11 h-11 rounded-2xl shrink-0 text-white font-bold text-sm"
        style={{
          background: isCommunity
            ? 'linear-gradient(135deg, #f95d00, #ff7a28)'
            : 'linear-gradient(135deg, #1a7a5a, #10b981)',
        }}
      >
        {isCommunity ? (
          <span className="material-symbols-outlined text-white" style={{ fontSize: 22 }}>groups</span>
        ) : (
          conv.member?.prenom?.charAt(0) || memberName?.charAt(0) || '?'
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <span className="text-sm font-semibold text-primary truncate font-sora">
            {memberName}
          </span>
          {lastMsg && <span className="text-xs text-on-surface-variant shrink-0">{getRelativeTime(lastMsg.created_at)}</span>}
        </div>
        {isCommunity ? (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#c2410c] bg-orange-50 px-2 py-0.5 rounded-full mb-1">
            Canal communauté
          </span>
        ) : (
          conv.member?.email && <p className="text-xs text-on-surface-variant truncate mb-0.5">{conv.member.email}</p>
        )}
        {lastMsg ? (
          <p className={`text-xs truncate ${conv.unread_count > 0 ? 'text-primary font-semibold' : 'text-on-surface-variant'}`}>
            {lastMsg.sender_id === conv.currentUserId ? 'Vous : ' : ''}{lastMsg.content}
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
          <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white" style={{ background: isAdmin ? 'linear-gradient(135deg, #f95d00, #ff7a28)' : 'linear-gradient(135deg, #1a7a5a, #10b981)' }}>
            {senderName.charAt(0).toUpperCase()}
          </div>
          <span className="text-xs font-semibold text-on-surface-variant">{senderName}</span>
          {isAdmin && <span className="text-xs font-bold px-1.5 py-0.5 rounded-full bg-[#f95d00]/10 text-[#c2410c]">Équipe</span>}
        </div>
      )}
      <div
        className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words ${isOwn ? 'text-white rounded-br-md' : 'bg-white border border-outline-variant/15 text-on-surface rounded-bl-md shadow-xs'}`}
        style={isOwn ? { background: 'linear-gradient(135deg, #f95d00, #ff7a28)' } : undefined}
      >
        {msg.content}
      </div>
      <span className="text-xs text-on-surface-variant mt-0.5 mx-2">
        {formatTime24h(msg.created_at)}
        {msg._sending && ' …'}
      </span>
    </div>
  );
}

export default function AdminMessages({ session }) {
  const { userId, email, metadata } = useSessionUser(session);
  const [searchParams, setSearchParams] = useSearchParams();
  const [profile] = useState(() =>
    userId ? { id: userId, email, role: metadata.role || 'admin', ...metadata } : null
  );

  // Vue principale : 'discussions' | 'demandes'
  const [mainSection, setMainSection] = useState(() =>
    searchParams.get('tab') === 'demandes' ? 'demandes' : 'discussions'
  );

  const [conversations, setConversations] = useState([]);
  const [canauxEnabled, setCanauxEnabled] = useState(false);
  const [togglingCanaux, setTogglingCanaux] = useState(false);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [showMobileChat, setShowMobileChat] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'channels' | 'direct'
  const [showNewConvModal, setShowNewConvModal] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [members, setMembers] = useState([]);
  const [searchingMembers, setSearchingMembers] = useState(false);
  const [creatingConv, setCreatingConv] = useState(false);

  // Demandes support membres (RM-31 + Amendement Admin)
  const [demandes, setDemandes] = useState([]);
  const [demandeFilter, setDemandeFilter] = useState('all');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [updatingDemandeId, setUpdatingDemandeId] = useState('');
  const [toast, setToast] = useState('');

  const messagesEndRef = useRef(null);
  const socketRef = useRef(null);
  const inputRef = useRef(null);
  const activeConvRef = useRef(null);
  const profileRef = useRef(null);
  const joinedRooms = useRef(new Set());

  useEffect(() => { profileRef.current = profile; }, [profile]);
  useEffect(() => { activeConvRef.current = activeConv; }, [activeConv]);
  useEffect(() => {
    if (searchParams.get('tab') === 'demandes') setMainSection('demandes');
  }, [searchParams]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const fetchConversations = useCallback(async () => {
    try {
      const data = await messagingApi.getAdminConversations();
      setConversations((data.conversations || []).map((c) => ({ ...c, currentUserId: profile?.id })));
      if (typeof data.canaux_communaute_actif === 'boolean') {
        setCanauxEnabled(data.canaux_communaute_actif);
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  const fetchDemandes = useCallback(async () => {
    try {
      const data = await messagingApi.getAdminDemandes();
      setDemandes(data.demandes || []);
      if (typeof data.canaux_communaute_actif === 'boolean') {
        setCanauxEnabled(data.canaux_communaute_actif);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (profile) {
      fetchConversations();
      fetchDemandes();
    }
  }, [profile, fetchConversations, fetchDemandes]);

  useEffect(() => {
    if (!profile) return;
    const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 1000 });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join:user', profile.id);
      socket.emit('join:staff');
      joinedRooms.current.clear();
      joinedRooms.current.add(`user:${profile.id}`);
    });

    socket.on('message:received', ({ conversation_id, message }) => {
      const active = activeConvRef.current;
      if (active?.id === conversation_id) {
        setMessages((prev) => (prev.find((m) => m.id === message.id) ? prev : [...prev, { ...message, _sending: false }]));
      }
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversation_id
            ? {
                ...c,
                last_message: { id: message.id, content: message.content, sender_id: message.sender_id, created_at: message.created_at },
                unread_count: active?.id === conversation_id ? 0 : (c.unread_count || 0) + (message.sender_id !== profileRef.current?.id ? 1 : 0),
              }
            : c
        )
      );
    });

    socket.on('conversation:update', ({ conversation_id, last_message }) => {
      setConversations((prev) => {
        const exists = prev.find((c) => c.id === conversation_id);
        if (exists) return prev.map((c) => (c.id === conversation_id ? { ...c, last_message } : c));
        fetchConversations();
        return prev;
      });
    });

    return () => { socket.disconnect(); };
  }, [profile, fetchConversations]);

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

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const handleSend = async () => {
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
    setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? { ...c, last_message: { id: tempId, content, sender_id: profile.id, created_at: now } } : c)));

    try {
      const data = await messagingApi.sendMessage(activeConv.id, content);
      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...data.message, _sending: false } : m)));
        setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? { ...c, last_message: { id: data.message.id, content, sender_id: profile.id, created_at: data.message.created_at } } : c)));
      }
    } catch (_) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setNewMessage(content);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleToggleCanaux = async () => {
    setTogglingCanaux(true);
    try {
      const next = !canauxEnabled;
      await tenantAdminApi.updateTenant({ canaux_communaute_actif: next });
      setCanauxEnabled(next);
      showToast(next ? 'Canaux communauté activés pour les membres.' : 'Canaux communauté masqués dans l\'espace membre.');
      await fetchConversations();
    } catch (err) {
      showToast(err.message || 'Action réservée au Responsable.');
    } finally {
      setTogglingCanaux(false);
    }
  };

  const handleUpdateDemande = async (demande, nextStatut) => {
    setUpdatingDemandeId(demande.id);
    try {
      const reponse = replyDrafts[demande.id] !== undefined ? replyDrafts[demande.id] : demande.reponse_admin;
      const res = await messagingApi.updateAdminDemande(demande.id, {
        statut: nextStatut || demande.statut,
        reponse_admin: reponse,
      });
      if (res?.demande) {
        setDemandes((prev) => prev.map((d) => (d.id === demande.id ? { ...d, ...res.demande } : d)));
      }
      showToast('Demande mise à jour et membre notifié.');
    } catch (err) {
      showToast(err.message || 'Erreur lors de la mise à jour.');
    } finally {
      setUpdatingDemandeId('');
    }
  };

  const openNewConvModal = async () => {
    setMemberSearch('');
    setShowNewConvModal(true);
    setSearchingMembers(true);
    try {
      const data = await messagingApi.searchMembers('');
      setMembers(data.members || []);
    } catch (_) {
    } finally {
      setSearchingMembers(false);
    }
  };

  const filteredMembers = members.filter((m) => {
    if (!memberSearch.trim()) return true;
    const s = memberSearch.toLowerCase();
    return `${m.prenom || ''} ${m.nom || ''}`.toLowerCase().includes(s) || (m.email || '').toLowerCase().includes(s);
  });

  const handleStartConversation = async (member) => {
    setCreatingConv(true);
    try {
      const data = await messagingApi.createAdminConversation({ member_id: member.id });
      if (data.conversation) {
        const convWithMeta = { ...data.conversation, member, last_message: null, unread_count: 0, currentUserId: profile?.id };
        setConversations((prev) => (prev.find((c) => c.id === convWithMeta.id) ? prev : [convWithMeta, ...prev]));
        joinConversation(convWithMeta.id);
        setMainSection('discussions');
        selectConversation(convWithMeta);
        setShowNewConvModal(false);
      }
    } catch (_) {
    } finally {
      setCreatingConv(false);
    }
  };

  const filteredConversations = conversations.filter((c) => {
    const isChan = c.type === 'group' || /canal/i.test(c.title || '');
    if (filterTab === 'channels' && !isChan) return false;
    if (filterTab === 'direct' && isChan) return false;
    if (!searchQuery.trim()) return true;
    const s = searchQuery.toLowerCase();
    const name = c.member ? `${c.member.prenom || ''} ${c.member.nom || ''}`.toLowerCase() : '';
    return name.includes(s) || (c.member?.email || '').toLowerCase().includes(s) || (c.title || '').toLowerCase().includes(s);
  });

  const filteredDemandes = demandeFilter === 'all' ? demandes : demandes.filter((d) => d.statut === demandeFilter);
  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);
  const openDemandesCount = demandes.filter((d) => d.statut !== 'resolue').length;

  return (
    <PortalLayout profile={profile}>
      <div className="max-w-6xl mx-auto px-1 sm:px-6 py-4 sm:py-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-bold text-primary font-sora">Communication &amp; Demandes</h1>
            {totalUnread + openDemandesCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full text-xs font-bold text-white bg-[#f95d00]">
                {totalUnread + openDemandesCount}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={togglingCanaux}
              onClick={handleToggleCanaux}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                canauxEnabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-on-surface-variant border-outline-variant/25'
              }`}
              title="Activer ou masquer l'onglet Canaux communauté côté Membres"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>groups</span>
              <span>Canaux communauté : {canauxEnabled ? 'Activés' : 'Masqués'}</span>
            </button>
            <button
              type="button"
              onClick={openNewConvModal}
              style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
              className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
              Nouvelle conversation
            </button>
          </div>
        </div>

        {toast && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
            {toast}
          </div>
        )}

        {/* Switcher Discussions / Demandes membres */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setMainSection('discussions'); setSearchParams({}); }}
            style={mainSection === 'discussions' ? { backgroundColor: '#f95d00', color: '#ffffff' } : undefined}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              mainSection === 'discussions' ? 'shadow-xs' : 'bg-white border border-outline-variant/20 text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>forum</span>
            Discussions ({conversations.length})
          </button>
          <button
            type="button"
            onClick={() => { setMainSection('demandes'); setSearchParams({ tab: 'demandes' }); }}
            style={mainSection === 'demandes' ? { backgroundColor: '#f95d00', color: '#ffffff' } : undefined}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              mainSection === 'demandes' ? 'shadow-xs' : 'bg-white border border-outline-variant/20 text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>support_agent</span>
            Demandes membres
            {openDemandesCount > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${mainSection === 'demandes' ? 'bg-white/25 text-white' : 'bg-[#f95d00] text-white'}`}>
                {openDemandesCount}
              </span>
            )}
          </button>
        </div>

        {mainSection === 'demandes' ? (
          /* ══ FILE DES DEMANDES SUPPORT MEMBRES ══ */
          <div className="bg-white rounded-3xl border border-outline-variant/15 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap gap-2 pb-3 border-b border-outline-variant/15">
              {[
                { key: 'all', label: `Toutes (${demandes.length})` },
                { key: 'ouverte', label: 'Ouvertes' },
                { key: 'en_cours', label: 'En cours' },
                { key: 'resolue', label: 'Résolues' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setDemandeFilter(f.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    demandeFilter === f.key ? 'bg-[#f95d00] text-white border-[#f95d00]' : 'border-outline-variant/25 text-on-surface-variant'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredDemandes.length === 0 ? (
              <div className="py-12 text-center text-sm text-on-surface-variant">
                Aucune demande membre dans cette vue.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredDemandes.map((d) => {
                  const stCfg = DEMANDE_STATUT_BADGES[d.statut] || DEMANDE_STATUT_BADGES.ouverte;
                  const memberLabel = d.membre ? `${d.membre.prenom || ''} ${d.membre.nom || ''}`.trim() || d.membre.email : 'Membre';
                  const draft = replyDrafts[d.id] !== undefined ? replyDrafts[d.id] : (d.reponse_admin || '');
                  return (
                    <div key={d.id} className="rounded-2xl border border-outline-variant/20 p-4 space-y-3 bg-surface-container-low/20">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-orange-50 text-[#c2410c] border border-orange-200">
                            {DEMANDE_TYPE_LABELS[d.type] || d.type}
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${stCfg.cls}`}>
                            {stCfg.label}
                          </span>
                          <span className="text-xs font-semibold text-primary">{memberLabel}</span>
                          {d.membre?.telephone && <span className="text-xs text-on-surface-variant">{d.membre.telephone}</span>}
                        </div>
                        <span className="text-xs text-on-surface-variant">{getRelativeTime(d.created_at)}</span>
                      </div>
                      <div>
                        <p className="font-sora font-bold text-primary text-sm">{d.sujet}</p>
                        <p className="text-xs text-on-surface-variant mt-1 whitespace-pre-line">{d.description}</p>
                      </div>
                      <div className="space-y-2 pt-2 border-t border-outline-variant/15">
                        <label className="block text-xs font-bold text-on-surface-variant">Réponse au membre</label>
                        <textarea
                          rows={2}
                          value={draft}
                          onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))}
                          placeholder="Rédigez une réponse visible dans l'onglet Demandes du membre…"
                          className="w-full px-3 py-2 rounded-xl border border-outline-variant/30 bg-white text-xs text-primary focus:outline-none focus:border-[#f95d00]"
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={updatingDemandeId === d.id}
                            onClick={() => handleUpdateDemande(d, 'en_cours')}
                            className="px-3 py-1.5 rounded-xl border border-[#f95d00]/35 text-[#c2410c] text-xs font-bold hover:bg-[#f95d00]/10 disabled:opacity-50 cursor-pointer"
                          >
                            Passer « En cours »
                          </button>
                          <button
                            type="button"
                            disabled={updatingDemandeId === d.id}
                            onClick={() => handleUpdateDemande(d, 'resolue')}
                            style={{ backgroundColor: '#1a7a5a', color: '#ffffff' }}
                            className="px-3.5 py-1.5 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer"
                          >
                            Marquer « Résolue » &amp; répondre
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ══ DISCUSSIONS DIRECTES & CANAUX ══ */
          <div className="flex rounded-2xl sm:rounded-3xl overflow-hidden border border-outline-variant/15 bg-white shadow-xs" style={{ height: 'calc(100dvh - 250px)', minHeight: '420px' }}>
            <div className={`w-full md:w-[340px] shrink-0 border-r border-outline-variant/15 flex flex-col bg-surface-container-low/20 ${showMobileChat ? 'hidden md:flex' : 'flex'}`}>
              <div className="p-3 border-b border-outline-variant/15 space-y-2">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant/60" style={{ fontSize: 18 }}>search</span>
                  <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Rechercher…" className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-outline-variant/20 text-xs text-primary focus:outline-none focus:border-[#f95d00]" />
                </div>
                <div className="flex p-0.5 rounded-xl bg-surface-container gap-1 text-xs font-bold">
                  <button type="button" onClick={() => setFilterTab('all')} className={`flex-1 py-1.5 rounded-lg cursor-pointer ${filterTab === 'all' ? 'bg-white shadow-2xs text-primary' : 'text-on-surface-variant'}`}>
                    Tous ({conversations.length})
                  </button>
                  <button type="button" onClick={() => setFilterTab('direct')} className={`flex-1 py-1.5 rounded-lg cursor-pointer ${filterTab === 'direct' ? 'bg-white shadow-2xs text-primary' : 'text-on-surface-variant'}`}>
                    Direct
                  </button>
                  {canauxEnabled && (
                    <button type="button" onClick={() => setFilterTab('channels')} className={`flex-1 py-1.5 rounded-lg cursor-pointer ${filterTab === 'channels' ? 'bg-[#f95d00] text-white' : 'text-on-surface-variant'}`}>
                      Canaux
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {loading ? (
                  <div className="flex items-center justify-center py-12"><span className="material-symbols-outlined animate-spin text-[#f95d00]" style={{ fontSize: 28 }}>progress_activity</span></div>
                ) : filteredConversations.length === 0 ? (
                  <div className="py-12 text-center text-xs text-on-surface-variant">Aucune discussion dans cette vue.</div>
                ) : filteredConversations.map((conv) => (
                  <ConversationItem key={conv.id} conv={{ ...conv, currentUserId: profile?.id }} isActive={activeConv?.id === conv.id} onClick={() => selectConversation(conv)} />
                ))}
              </div>
            </div>

            <div className={`flex-1 flex flex-col bg-white min-w-0 ${showMobileChat ? 'flex' : 'hidden md:flex'}`}>
              {!activeConv ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <span className="w-16 h-16 rounded-2xl bg-[#f95d00]/10 text-[#f95d00] flex items-center justify-center">
                    <span className="material-symbols-outlined" style={{ fontSize: 32 }}>forum</span>
                  </span>
                  <p className="text-sm font-bold text-primary font-sora">Sélectionnez une discussion</p>
                  <p className="text-xs text-on-surface-variant">Échangez en temps réel avec vos membres.</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3 px-5 py-4 border-b border-outline-variant/15">
                    <button type="button" onClick={() => setShowMobileChat(false)} className="md:hidden w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface-container cursor-pointer">
                      <span className="material-symbols-outlined" style={{ fontSize: 20 }}>arrow_back</span>
                    </button>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-primary truncate font-sora">
                        {activeConv.type === 'group' ? activeConv.title : (activeConv.member ? `${activeConv.member.prenom || ''} ${activeConv.member.nom || ''}`.trim() : activeConv.title)}
                      </p>
                      <p className="text-xs text-on-surface-variant truncate">{activeConv.member?.email || 'Discussion'}</p>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto px-5 py-4 bg-surface-container-low/30">
                    {messages.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-on-surface-variant">Démarrez la conversation</div>
                    ) : (
                      <>
                        {messages.map((msg, idx) => {
                          const isOwn = msg.sender_id === profile?.id;
                          const prevMsg = messages[idx - 1];
                          const showSender = !prevMsg || prevMsg.sender_id !== msg.sender_id;
                          const showDate = !prevMsg || getDateLabel(msg.created_at) !== getDateLabel(prevMsg.created_at);
                          return (
                            <React.Fragment key={msg.id}>
                              {showDate && <div className="flex items-center justify-center my-4"><span className="text-xs font-semibold text-on-surface-variant px-3 py-1 rounded-full bg-white border border-outline-variant/15">{getDateLabel(msg.created_at)}</span></div>}
                              <MessageBubble msg={msg} isOwn={isOwn} showSender={showSender} />
                            </React.Fragment>
                          );
                        })}
                        <div ref={messagesEndRef} />
                      </>
                    )}
                  </div>
                  <div className="px-5 py-4 border-t border-outline-variant/15 bg-white">
                    <div className="flex items-end gap-3">
                      <textarea
                        ref={inputRef}
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                        placeholder="Écrivez votre message…"
                        rows={1}
                        className="flex-1 px-4 py-3 rounded-2xl bg-surface-container-low border border-outline-variant/20 text-sm text-primary focus:outline-none focus:border-[#f95d00] resize-none"
                      />
                      <button
                        type="button"
                        onClick={handleSend}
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

        {/* Modale nouvelle conversation */}
        {showNewConvModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs px-4">
            <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl border border-outline-variant/15">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-primary font-sora">Nouvelle conversation</h3>
                <button type="button" onClick={() => setShowNewConvModal(false)} className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface-container cursor-pointer">
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
                </button>
              </div>
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Rechercher un membre…"
                autoFocus
                className="w-full px-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/20 text-sm mb-3 focus:outline-none focus:border-[#f95d00]"
              />
              <div className="max-h-[300px] overflow-y-auto space-y-1">
                {searchingMembers ? (
                  <div className="py-8 text-center text-xs text-on-surface-variant">Chargement…</div>
                ) : filteredMembers.length === 0 ? (
                  <p className="text-sm text-on-surface-variant text-center py-8">Aucun membre trouvé</p>
                ) : filteredMembers.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => handleStartConversation(member)}
                    disabled={creatingConv}
                    className="w-full text-left flex items-center gap-3 p-3 rounded-xl hover:bg-surface-container-low transition cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0 bg-[#f95d00]">
                      {(member.prenom || member.nom || '?').charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-primary truncate">{member.prenom || ''} {member.nom || ''}</p>
                      <p className="text-xs text-on-surface-variant truncate">{member.email}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
