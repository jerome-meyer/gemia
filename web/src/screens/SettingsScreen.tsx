import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  Plus,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { fetchStremioManifest } from '../api/stremio.ts';
import { testTmdbConnection } from '../api/tmdb.ts';
import { getTorBoxUser } from '../api/torbox.ts';
import { fetchOptionalTrackerRatio, testTorznabConnection } from '../api/torznab.ts';
import {
  getTraktUsername,
  pollTraktDeviceToken,
  requestTraktDeviceCode,
  type TraktDeviceCode,
} from '../api/trakt.ts';
import { IOS_WEB_PLAYERS } from '../engine/iosPlayers.ts';
import { formatBytes } from '../engine/streamParser.ts';
import type { AppSettings, StremioAddonConfig, WebPlayerChoice } from '../types/models.ts';

interface SettingsScreenProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  addons: StremioAddonConfig[];
  onAddAddon: (addon: StremioAddonConfig) => void;
  onToggleAddon: (baseUrl: string, enabled: boolean) => void;
  onRemoveAddon: (baseUrl: string) => void;
  demoMode: boolean;
}

const SECTION_LINKS = [
  { id: 'sec-keys', label: 'Clés API' },
  { id: 'sec-player', label: 'Lecteur' },
  { id: 'sec-trackers', label: 'Trackers privés' },
  { id: 'sec-trakt', label: 'Trakt' },
  { id: 'sec-addons', label: 'Addons' },
  { id: 'sec-quality', label: 'Qualité' },
] as const;

export function SettingsScreen({
  settings,
  onUpdateSettings,
  addons,
  onAddAddon,
  onToggleAddon,
  onRemoveAddon,
  demoMode,
}: SettingsScreenProps) {
  const [statusMap, setStatusMap] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [c411Ratio, setC411Ratio] = useState<string | null>(null);
  const [tr4kerRatio, setTr4kerRatio] = useState<string | null>(null);
  const [newAddonUrl, setNewAddonUrl] = useState('');
  const [traktCode, setTraktCode] = useState<TraktDeviceCode | null>(null);

  // Valeurs de démonstration masquées (en points uniquement, zéro vraie clé)
  const effectiveSettings: AppSettings = demoMode
    ? {
        ...settings,
        torBoxApiKey: 'demo-torbox-placeholder-key',
        tmdbApiKey: 'demo-tmdb-placeholder-key',
        c411ApiKey: 'demo-c411-placeholder-key',
        c411Enabled: true,
        tr4kerApiKey: 'demo-tr4ker-placeholder-key',
        tr4kerEnabled: true,
        playerChoice: settings.playerChoice || 'default',
      }
    : settings;

  const patchAndNotify = (patch: Partial<AppSettings>, message?: string) => {
    onUpdateSettings(patch);
    if (message) {
      setSavedNotice(message);
      window.setTimeout(() => setSavedNotice(null), 2200);
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Sonde silencieuse du ratio si supporté par le tracker
  useEffect(() => {
    if (demoMode) return;
    if (settings.c411Enabled && settings.c411ApiKey.trim()) {
      void fetchOptionalTrackerRatio(settings.c411BaseUrl, settings.c411ApiKey).then(setC411Ratio);
    } else {
      setC411Ratio(null);
    }
  }, [demoMode, settings.c411ApiKey, settings.c411BaseUrl, settings.c411Enabled]);

  useEffect(() => {
    if (demoMode) return;
    if (settings.tr4kerEnabled && settings.tr4kerApiKey.trim()) {
      void fetchOptionalTrackerRatio(settings.tr4kerBaseUrl, settings.tr4kerApiKey).then(
        setTr4kerRatio,
      );
    } else {
      setTr4kerRatio(null);
    }
  }, [demoMode, settings.tr4kerApiKey, settings.tr4kerBaseUrl, settings.tr4kerEnabled]);

  // Polling Trakt Device Flow
  useEffect(() => {
    if (!traktCode) return;
    const intervalMs = Math.max(3, traktCode.interval) * 1000;
    const timer = window.setInterval(() => {
      void pollTraktDeviceToken(
        settings.traktClientId,
        settings.traktClientSecret,
        traktCode.deviceCode,
      )
        .then(async (tok) => {
          if (!tok) return;
          const username = await getTraktUsername(settings.traktClientId, tok.accessToken);
          onUpdateSettings({
            traktAccessToken: tok.accessToken,
            traktRefreshToken: tok.refreshToken,
            traktUsername: username || 'Connecté',
          });
          setTraktCode(null);
          setStatusMap((m) => ({ ...m, trakt: `Connecté à Trakt (${username || 'OK'})` }));
        })
        .catch(() => {
          // Continue until expired
        });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [onUpdateSettings, settings.traktClientId, settings.traktClientSecret, traktCode]);

  const setStatus = (key: string, msg: string) =>
    setStatusMap((prev) => ({ ...prev, [key]: msg }));

  const testTorBox = async () => {
    setStatus('torbox', 'Vérification...');
    try {
      const user = await getTorBoxUser(settings.torBoxApiKey);
      setStatus(
        'torbox',
        `Connecté (${user.planName}) · ${formatBytes(user.totalDownloadedBytes)} téléchargés`,
      );
    } catch (err) {
      setStatus('torbox', err instanceof Error ? err.message : 'Erreur TorBox');
    }
  };

  const testTmdb = async () => {
    setStatus('tmdb', 'Vérification...');
    try {
      const msg = await testTmdbConnection(settings.tmdbApiKey);
      setStatus('tmdb', msg);
    } catch (err) {
      setStatus('tmdb', err instanceof Error ? err.message : 'Erreur TMDB');
    }
  };

  const testTracker = async (id: 'c411' | 'tr4ker', baseUrl: string, apiKey: string) => {
    setStatus(id, 'Test Torznab...');
    try {
      const msg = await testTorznabConnection(baseUrl, apiKey);
      setStatus(id, msg);
      const ratio = await fetchOptionalTrackerRatio(baseUrl, apiKey);
      if (id === 'c411') setC411Ratio(ratio);
      else setTr4kerRatio(ratio);
    } catch (err) {
      setStatus(id, err instanceof Error ? err.message : 'Erreur tracker');
    }
  };

  const startTraktPairing = async () => {
    setStatus('trakt', 'Demande de code Trakt...');
    try {
      const code = await requestTraktDeviceCode(settings.traktClientId);
      setTraktCode(code);
      setStatus('trakt', 'Validez le code ci-dessous sur trakt.tv/activate');
    } catch (err) {
      setStatus('trakt', err instanceof Error ? err.message : 'Erreur Trakt');
    }
  };

  const handleInstallAddon = async () => {
    if (!newAddonUrl.trim()) return;
    setStatus('addon', 'Vérification du manifest...');
    try {
      const addon = await fetchStremioManifest(newAddonUrl);
      onAddAddon(addon);
      setNewAddonUrl('');
      setStatus('addon', `Addon « ${addon.name} » ajouté`);
    } catch (err) {
      setStatus('addon', err instanceof Error ? err.message : 'Addon invalide');
    }
  };

  const playerOptions: {
    id: WebPlayerChoice;
    name: string;
    badge: string;
    desc: string;
    appStoreUrl?: string;
  }[] = [
    ...IOS_WEB_PLAYERS.map((p) => ({
      id: p.id as WebPlayerChoice,
      name: p.name,
      badge: p.badge,
      desc: p.description,
      appStoreUrl: p.appStoreUrl,
    })),
    {
      id: 'ask',
      name: 'Demander à chaque lecture',
      badge: 'Menu iOS 26',
      desc: 'Ouvre la feuille de choix (Lecteur natif, VLC, Outplayer, Infuse) avant chaque vidéo.',
    },
  ];

  const hasTorBox = Boolean(effectiveSettings.torBoxApiKey.trim());
  const hasTmdb = Boolean(effectiveSettings.tmdbApiKey.trim());

  return (
    <div className="min-h-dvh pb-44 md:pb-20">
      {/* Header sticky avec accès rapide aux 6 sections */}
      <div className="safe-top sticky top-0 z-30 px-4 pb-3 pt-3 md:px-8 bg-[#06070b]/92 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="type-display text-white">Réglages</h1>
            <p className="mt-0.5 text-[0.78rem] text-white/55">
              Enregistrement automatique sur cet appareil.
            </p>
          </div>
          {savedNotice && (
            <span className="rounded-full bg-[#30d158]/18 border border-[#30d158]/35 px-3 py-1 text-[0.74rem] font-semibold text-[#30d158]">
              {savedNotice}
            </span>
          )}
        </div>

        {/* Navigation rapide vers toutes les sections de config */}
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-0.5">
          {SECTION_LINKS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              className="fluid-press shrink-0 rounded-full bg-white/10 px-3.5 py-1.5 text-[0.76rem] font-semibold text-white/85 hover:bg-white/15"
            >
              {sec.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-6 px-4 pt-4 md:px-8">
        {/* Résumé rapide d'état de configuration */}
        <div className="ios26-surface-card rounded-[22px] px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.78rem]">
          <StatusPill ok={hasTorBox} label="TorBox" onClick={() => scrollToSection('sec-keys')} />
          <StatusPill ok={hasTmdb} label="TMDB" onClick={() => scrollToSection('sec-keys')} />
          <StatusPill
            ok={true}
            label={`Lecteur : ${
              effectiveSettings.playerChoice === 'default'
                ? 'Défaut'
                : effectiveSettings.playerChoice === 'vlc'
                  ? 'VLC'
                  : effectiveSettings.playerChoice === 'outplayer'
                    ? 'Outplayer'
                    : effectiveSettings.playerChoice === 'infuse'
                      ? 'Infuse'
                      : 'Demander'
            }`}
            onClick={() => scrollToSection('sec-player')}
          />
          <StatusPill
            ok={
              (effectiveSettings.c411Enabled && Boolean(effectiveSettings.c411ApiKey.trim())) ||
              (effectiveSettings.tr4kerEnabled && Boolean(effectiveSettings.tr4kerApiKey.trim()))
            }
            label="Trackers privés (optionnel)"
            onClick={() => scrollToSection('sec-trackers')}
          />
        </div>

        {/* 1. Services principaux — EN PREMIER pour être visible immédiatement */}
        <section id="sec-keys" className="scroll-mt-36 ios26-surface-card rounded-[26px] p-5 space-y-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4.5 w-4.5 text-[#64d2ff]" />
            <h2 className="text-[1.05rem] font-bold text-white">
              1. Clés API principales (TorBox & TMDB)
            </h2>
          </div>

          <SecretField
            label="Clé API TorBox"
            value={effectiveSettings.torBoxApiKey}
            onChange={(v) => onUpdateSettings({ torBoxApiKey: v })}
            placeholder="Collez votre clé API TorBox"
            linkLabel="Obtenir ma clé sur torbox.app/settings"
            linkUrl="https://torbox.app/settings"
            onTest={testTorBox}
            status={statusMap.torbox}
          />

          <div className="h-px bg-white/10" />

          <SecretField
            label="Clé API TMDB (v3 ou Read Access Token v4)"
            value={effectiveSettings.tmdbApiKey}
            onChange={(v) => onUpdateSettings({ tmdbApiKey: v })}
            placeholder="Collez votre clé API TMDB"
            linkLabel="Obtenir une clé gratuite sur themoviedb.org"
            linkUrl="https://www.themoviedb.org/settings/api"
            onTest={testTmdb}
            status={statusMap.tmdb}
          />
        </section>

        {/* 2. Lecteur vidéo iOS / Web (compact & clair) */}
        <section id="sec-player" className="scroll-mt-36 ios26-surface-card rounded-[26px] p-5">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4.5 w-4.5 text-[#64d2ff]" />
            <h2 className="text-[1.05rem] font-bold text-white">2. Lecteur vidéo (iOS & Web)</h2>
          </div>
          <p className="mt-1 text-[0.78rem] text-white/60">
            Lecteur par défaut du téléphone (Safari / AirPlay / PiP) ou lecteur iOS gratuit (VLC,
            Outplayer, Infuse).
          </p>

          <div className="mt-3.5 space-y-2">
            {playerOptions.map((opt) => {
              const active = effectiveSettings.playerChoice === opt.id;
              return (
                <div
                  key={opt.id}
                  onClick={() =>
                    patchAndNotify({ playerChoice: opt.id }, `Lecteur : ${opt.name.split(' ')[0]}`)
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      patchAndNotify({ playerChoice: opt.id }, `Lecteur : ${opt.name.split(' ')[0]}`);
                    }
                  }}
                  className={`fluid-press cursor-pointer rounded-2xl border px-3.5 py-2.5 transition-colors ${
                    active
                      ? 'border-[#0a84ff] bg-[#0a84ff]/15'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[0.88rem] font-bold text-white">{opt.name}</span>
                        <span className="rounded-full bg-white/12 px-2 py-0.5 text-[0.66rem] font-semibold text-white/80">
                          {opt.badge}
                        </span>
                        {opt.appStoreUrl && (
                          <a
                            href={opt.appStoreUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-[0.72rem] font-semibold text-[#64d2ff] hover:underline"
                          >
                            App Store
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      <p className="mt-0.5 text-[0.74rem] leading-snug text-white/58">{opt.desc}</p>
                    </div>
                    <div
                      className={`flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? 'border-[#0a84ff] bg-[#0a84ff] text-white'
                          : 'border-white/25 bg-transparent'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Trackers Privés Torznab (C411 & Tr4ker) */}
        <section
          id="sec-trackers"
          className="scroll-mt-36 ios26-surface-card rounded-[26px] p-5 space-y-5"
        >
          <div className="flex items-center gap-2">
            <Shield className="h-4.5 w-4.5 text-[#ffd60a]" />
            <h2 className="text-[1.02rem] font-bold text-white">
              3. Trackers privés Torznab (C411 & Tr4ker)
            </h2>
          </div>

          <div className="space-y-3">
            <ToggleRow
              label="Activer C411 (c411.org)"
              description="Recherche Torznab privée en renfort de Torrentio."
              checked={effectiveSettings.c411Enabled}
              onChange={(v) => patchAndNotify({ c411Enabled: v }, v ? 'C411 activé' : 'C411 désactivé')}
            />
            {effectiveSettings.c411Enabled && (
              <div className="space-y-3 pl-1">
                <input
                  type="url"
                  value={effectiveSettings.c411BaseUrl}
                  onChange={(e) => onUpdateSettings({ c411BaseUrl: e.target.value })}
                  placeholder="https://c411.org/api"
                  className="w-full rounded-2xl bg-black/35 border border-white/12 px-3.5 py-2.5 text-[0.84rem] text-white focus:border-[#0a84ff] focus:outline-none"
                />
                <SecretField
                  label="Clé API C411"
                  value={effectiveSettings.c411ApiKey}
                  onChange={(v) => onUpdateSettings({ c411ApiKey: v })}
                  placeholder="Clé API Torznab C411"
                  linkLabel="Ouvrir c411.org/user/integrations"
                  linkUrl="https://c411.org/user/integrations"
                  onTest={() =>
                    void testTracker('c411', effectiveSettings.c411BaseUrl, effectiveSettings.c411ApiKey)
                  }
                  status={statusMap.c411}
                />
                {c411Ratio && (
                  <div className="inline-flex rounded-full bg-[#30d158]/15 px-3 py-1 text-[0.75rem] font-semibold text-[#30d158]">
                    {c411Ratio}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="h-px bg-white/10" />

          <div className="space-y-3">
            <ToggleRow
              label="Activer Tr4ker (tr4ker.net)"
              description="Second tracker privé Torznab avec protection anti-ratio."
              checked={effectiveSettings.tr4kerEnabled}
              onChange={(v) =>
                patchAndNotify({ tr4kerEnabled: v }, v ? 'Tr4ker activé' : 'Tr4ker désactivé')
              }
            />
            {effectiveSettings.tr4kerEnabled && (
              <div className="space-y-3 pl-1">
                <input
                  type="url"
                  value={effectiveSettings.tr4kerBaseUrl}
                  onChange={(e) => onUpdateSettings({ tr4kerBaseUrl: e.target.value })}
                  placeholder="https://tr4ker.net/api/torznab"
                  className="w-full rounded-2xl bg-black/35 border border-white/12 px-3.5 py-2.5 text-[0.84rem] text-white focus:border-[#0a84ff] focus:outline-none"
                />
                <SecretField
                  label="Clé API Tr4ker"
                  value={effectiveSettings.tr4kerApiKey}
                  onChange={(v) => onUpdateSettings({ tr4kerApiKey: v })}
                  placeholder="Clé API Torznab Tr4ker"
                  linkLabel="Ouvrir tr4ker.net"
                  linkUrl="https://tr4ker.net"
                  onTest={() =>
                    void testTracker(
                      'tr4ker',
                      effectiveSettings.tr4kerBaseUrl,
                      effectiveSettings.tr4kerApiKey,
                    )
                  }
                  status={statusMap.tr4ker}
                />
                {tr4kerRatio && (
                  <div className="inline-flex rounded-full bg-[#30d158]/15 px-3 py-1 text-[0.75rem] font-semibold text-[#30d158]">
                    {tr4kerRatio}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="h-px bg-white/10" />

          <ToggleRow
            label="Mode anti-ratio : fallback uniquement"
            description="N’interroge C411 et Tr4ker automatiquement que si Torrentio n’a aucune source française déjà en cache TorBox."
            checked={effectiveSettings.privateTrackersFallbackOnly}
            onChange={(v) => onUpdateSettings({ privateTrackersFallbackOnly: v })}
          />

          <ToggleRow
            label="Confirmer avant un torrent privé non caché (seed=2)"
            description="Affiche une confirmation avant d’envoyer un .torrent privé non caché sur TorBox."
            checked={effectiveSettings.confirmBeforePrivateUncached}
            onChange={(v) => onUpdateSettings({ confirmBeforePrivateUncached: v })}
          />
        </section>

        {/* 4. Trakt.tv */}
        <section
          id="sec-trakt"
          className="scroll-mt-36 ios26-surface-card rounded-[26px] p-5 space-y-4"
        >
          <div className="type-overline">4. Synchronisation Trakt.tv (optionnel)</div>
          <SecretField
            label="Trakt Client ID"
            value={effectiveSettings.traktClientId}
            onChange={(v) => onUpdateSettings({ traktClientId: v })}
            placeholder="Client ID Trakt"
            linkLabel="Créer une app sur trakt.tv/oauth/applications"
            linkUrl="https://trakt.tv/oauth/applications"
          />
          <SecretField
            label="Trakt Client Secret"
            value={effectiveSettings.traktClientSecret}
            onChange={(v) => onUpdateSettings({ traktClientSecret: v })}
            placeholder="Client Secret Trakt"
          />

          {effectiveSettings.traktAccessToken ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#30d158]/12 border border-[#30d158]/25 px-3.5 py-2.5">
              <span className="text-[0.82rem] font-semibold text-[#30d158]">
                Connecté : {effectiveSettings.traktUsername || 'Compte Trakt'}
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    traktAccessToken: '',
                    traktRefreshToken: '',
                    traktUsername: '',
                  })
                }
                className="rounded-full bg-white/10 px-3 py-1 text-[0.75rem] font-semibold text-white"
              >
                Déconnecter
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void startTraktPairing()}
              className="fluid-press inline-flex items-center gap-2 rounded-full bg-white/12 px-4 py-2 text-[0.82rem] font-semibold text-white hover:bg-white/18"
            >
              <Play className="h-3.5 w-3.5" />
              Connecter mon compte Trakt
            </button>
          )}

          {traktCode && (
            <div className="rounded-2xl bg-[#0a84ff]/15 border border-[#0a84ff]/35 p-4">
              <div className="text-[0.76rem] text-white/75">
                Code à saisir sur{' '}
                <a
                  href={traktCode.verificationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#64d2ff] underline"
                >
                  {traktCode.verificationUrl}
                </a>
              </div>
              <div className="mt-1.5 font-mono text-[1.5rem] font-extrabold tracking-[0.18em] text-white">
                {traktCode.userCode}
              </div>
            </div>
          )}

          {statusMap.trakt && <div className="text-[0.78rem] text-[#64d2ff]">{statusMap.trakt}</div>}
        </section>

        {/* 5. Addons Stremio */}
        <section
          id="sec-addons"
          className="scroll-mt-36 ios26-surface-card rounded-[26px] p-5 space-y-4"
        >
          <div className="type-overline">5. Addons Stremio (Option B Souveraine)</div>

          <div className="space-y-2.5">
            {addons.map((addon) => (
              <div
                key={addon.baseUrl}
                className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/8 px-3.5 py-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-[0.88rem] font-semibold text-white">
                    {addon.name}
                  </div>
                  <div className="truncate text-[0.72rem] text-white/45">{addon.baseUrl}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={addon.enabled}
                    onChange={(e) => onToggleAddon(addon.baseUrl, e.target.checked)}
                    className="h-4 w-4 accent-[#0a84ff]"
                  />
                  {!addon.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => onRemoveAddon(addon.baseUrl)}
                      aria-label="Supprimer l'addon"
                      className="text-[#ff6961] hover:text-[#ff453a]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={newAddonUrl}
              onChange={(e) => setNewAddonUrl(e.target.value)}
              placeholder="https://.../manifest.json"
              className="flex-1 rounded-2xl bg-black/35 border border-white/12 px-3.5 py-2 text-[0.82rem] text-white focus:border-[#0a84ff] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleInstallAddon()}
              className="fluid-press inline-flex items-center gap-1 rounded-2xl bg-white px-4 py-2 text-[0.82rem] font-bold text-[#06070b]"
            >
              <Plus className="h-4 w-4" />
              Ajouter
            </button>
          </div>
          {statusMap.addon && <div className="text-[0.78rem] text-[#64d2ff]">{statusMap.addon}</div>}
        </section>

        {/* 6. Qualité & Langues */}
        <section
          id="sec-quality"
          className="scroll-mt-36 ios26-surface-card rounded-[26px] p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#64d2ff]" />
            <h2 className="text-[1.02rem] font-bold text-white">6. Qualité & Langues</h2>
          </div>

          <ToggleRow
            label="Adapter la recommandation à la connexion"
            description="Met en avant la meilleure source fluide selon votre débit estimé."
            checked={effectiveSettings.autoQualityByNetwork}
            onChange={(v) => onUpdateSettings({ autoQualityByNetwork: v })}
          />

          <ToggleRow
            label="Exiger sous-titres FR ou EN en VO"
            description="Privilégie les pistes VF, VFF, MULTI, VOSTFR et VOSTA."
            checked={effectiveSettings.requireFrOrEnSub}
            onChange={(v) => onUpdateSettings({ requireFrOrEnSub: v })}
          />

          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <div className="text-[0.88rem] font-semibold text-white">Résolution minimale</div>
              <div className="text-[0.75rem] text-white/55">
                Masque les releases de qualité inférieure par défaut.
              </div>
            </div>
            <div className="flex gap-1.5">
              {[480, 720, 1080].map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => patchAndNotify({ minResolution: res }, `Minimum : ${res}p`)}
                  className={`fluid-press rounded-full px-3 py-1 text-[0.76rem] font-semibold ${
                    effectiveSettings.minResolution === res
                      ? 'bg-white text-[#06070b]'
                      : 'bg-white/10 text-white/75'
                  }`}
                >
                  {res}p
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function StatusPill({
  ok,
  label,
  onClick,
}: {
  ok: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 font-medium text-white/80 hover:text-white"
    >
      {ok ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
      ) : (
        <Circle className="h-3.5 w-3.5 text-white/35" />
      )}
      <span>{label}</span>
    </button>
  );
}

function SecretField({
  label,
  value,
  onChange,
  placeholder,
  linkLabel,
  linkUrl,
  onTest,
  status,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  linkLabel?: string;
  linkUrl?: string;
  onTest?: () => void;
  status?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-2">
      <label className="block text-[0.86rem] font-semibold text-white">{label}</label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <input
            type={visible ? 'text' : 'password'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-2xl bg-black/35 border border-white/12 pl-3.5 pr-10 py-2.5 text-[0.84rem] text-white placeholder-white/35 focus:border-[#0a84ff] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Masquer la clé' : 'Afficher la clé'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/55 hover:text-white"
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {onTest && (
          <button
            type="button"
            onClick={onTest}
            className="fluid-press shrink-0 rounded-2xl bg-white/12 px-3.5 py-2.5 text-[0.8rem] font-semibold text-white hover:bg-white/18"
          >
            Tester
          </button>
        )}
      </div>

      {linkUrl && linkLabel && (
        <a
          href={linkUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[0.75rem] font-medium text-[#64d2ff] hover:underline"
        >
          {linkLabel}
          <ExternalLink className="h-3 w-3" />
        </a>
      )}

      {status && <div className="text-[0.76rem] text-[#30d158]">{status}</div>}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <div className="text-[0.88rem] font-semibold text-white">{label}</div>
        <div className="mt-0.5 text-[0.75rem] leading-relaxed text-white/55">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[#30d158]' : 'bg-white/18'
        }`}
      >
        <span
          className={`block h-5.5 w-5.5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
          }`}
        />
      </button>
    </div>
  );
}
