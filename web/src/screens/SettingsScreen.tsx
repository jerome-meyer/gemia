import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Monitor,
  Play,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { getAllDebridUser } from '../api/alldebrid.ts';
import { fetchStremioManifest } from '../api/stremio.ts';
import { testTmdbConnection } from '../api/tmdb.ts';
import { getTorBoxUser } from '../api/torbox.ts';
import { checkDesktopUpdate, type AppUpdateInfo } from '../api/updater.ts';
import {
  getTraktUsername,
  pollTraktDeviceToken,
  requestTraktDeviceCode,
  TraktFatalPollError,
  type TraktDeviceCode,
} from '../api/trakt.ts';
import { getDesktopBridge, isDesktopApp } from '../engine/desktopBridge.ts';
import {
  detectClientPlatform,
  getPlayersForCurrentPlatform,
} from '../engine/iosPlayers.ts';
import { formatBytes } from '../engine/streamParser.ts';
import { getTasteSummary } from '../engine/tastePreferences.ts';
import { resolveActiveDebridProvider } from '../store/useGemioStore.ts';
import { TastePreferencesPage } from '../components/TastePreferencesView.tsx';
import {
  debridProviderLabel,
  type AppSettings,
  type DebridProvider,
  type StremioAddonConfig,
  type WebPlayerChoice,
} from '../types/models.ts';

interface SettingsScreenProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  addons: StremioAddonConfig[];
  onAddAddon: (addon: StremioAddonConfig) => void;
  onToggleAddon: (baseUrl: string, enabled: boolean) => void;
  onRemoveAddon: (baseUrl: string) => void;
  onUpdateFound?: (info: AppUpdateInfo) => void;
  demoMode: boolean;
}

interface StatusMessage {
  text: string;
  tone: 'info' | 'success' | 'error';
}

const SECTION_LINKS = [
  { id: 'sec-keys', label: 'Clés API' },
  { id: 'sec-player', label: 'Lecteur' },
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
  onUpdateFound,
  demoMode,
}: SettingsScreenProps) {
  const [statusMap, setStatusMap] = useState<Record<string, StatusMessage>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [newAddonUrl, setNewAddonUrl] = useState('');
  const [traktCode, setTraktCode] = useState<TraktDeviceCode | null>(null);
  const [tasteSubpageOpen, setTasteSubpageOpen] = useState(false);

  const savedTimerRef = useRef<number | null>(null);
  const platform = useMemo(() => detectClientPlatform(), []);
  const platformPlayers = useMemo(() => getPlayersForCurrentPlatform(), []);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  // Valeurs de démonstration masquées (en points uniquement, zéro vraie clé)
  const effectiveSettings: AppSettings = demoMode
    ? {
        ...settings,
        torBoxApiKey: 'demo-torbox-placeholder-key',
        allDebridApiKey: 'demo-alldebrid-placeholder-key',
        tmdbApiKey: 'demo-tmdb-placeholder-key',
        playerChoice: settings.playerChoice || 'default',
      }
    : settings;

  const activeDebrid = resolveActiveDebridProvider(effectiveSettings);

  const patchAndNotify = (patch: Partial<AppSettings>, message?: string) => {
    onUpdateSettings(patch);
    if (message) {
      setSavedNotice(message);
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSavedNotice(null), 2200);
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const setStatus = (key: string, text: string, tone: StatusMessage['tone']) =>
    setStatusMap((prev) => ({ ...prev, [key]: { text, tone } }));

  // Polling Trakt Device Flow — avec expiration, arrêt sur erreur fatale et garde anti-chevauchement
  useEffect(() => {
    if (!traktCode) return;
    const intervalMs = Math.max(4, traktCode.interval) * 1000;
    const expiresAt = Date.now() + Math.max(60, traktCode.expiresIn) * 1000;
    let cancelled = false;
    let inFlight = false;

    const timer = window.setInterval(() => {
      if (cancelled || inFlight) return;
      if (Date.now() > expiresAt) {
        setTraktCode(null);
        setStatus('trakt', 'Code expiré, veuillez recommencer.', 'error');
        return;
      }
      inFlight = true;
      void pollTraktDeviceToken(
        settings.traktClientId,
        settings.traktClientSecret,
        traktCode.deviceCode,
      )
        .then(async (tok) => {
          if (cancelled || !tok) return;
          const username = await getTraktUsername(settings.traktClientId, tok.accessToken);
          if (cancelled) return;
          onUpdateSettings({
            traktAccessToken: tok.accessToken,
            traktRefreshToken: tok.refreshToken,
            traktUsername: username || 'Connecté',
          });
          setTraktCode(null);
          setStatus('trakt', `Connecté à Trakt (${username || 'OK'})`, 'success');
        })
        .catch((err) => {
          if (cancelled) return;
          if (err instanceof TraktFatalPollError) {
            setTraktCode(null);
            setStatus('trakt', err.message, 'error');
          }
        })
        .finally(() => {
          inFlight = false;
        });
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [onUpdateSettings, settings.traktClientId, settings.traktClientSecret, traktCode]);

  const testTorBox = async () => {
    setStatus('torbox', 'Vérification…', 'info');
    try {
      const user = await getTorBoxUser(effectiveSettings.torBoxApiKey);
      setStatus(
        'torbox',
        `Connecté (${user.planName}) · ${formatBytes(user.totalDownloadedBytes)} téléchargés`,
        'success',
      );
    } catch (err) {
      setStatus('torbox', err instanceof Error ? err.message : 'Erreur TorBox', 'error');
    }
  };

  const testAllDebrid = async () => {
    setStatus('alldebrid', 'Vérification…', 'info');
    try {
      const user = await getAllDebridUser(effectiveSettings.allDebridApiKey);
      const tier = user.isPremium ? 'Premium' : user.isTrial ? 'Essai' : 'Gratuit';
      setStatus('alldebrid', `Connecté : ${user.username} (${tier}) ✓`, 'success');
    } catch (err) {
      setStatus('alldebrid', err instanceof Error ? err.message : 'Erreur AllDebrid', 'error');
    }
  };

  const testTmdb = async () => {
    setStatus('tmdb', 'Vérification…', 'info');
    try {
      const msg = await testTmdbConnection(effectiveSettings.tmdbApiKey);
      setStatus('tmdb', msg, 'success');
    } catch (err) {
      setStatus('tmdb', err instanceof Error ? err.message : 'Erreur TMDB', 'error');
    }
  };

  const startTraktPairing = async () => {
    setStatus('trakt', 'Demande de code Trakt…', 'info');
    try {
      const code = await requestTraktDeviceCode(settings.traktClientId);
      setTraktCode(code);
      setStatus('trakt', 'Validez le code ci-dessous sur trakt.tv/activate', 'info');
    } catch (err) {
      setStatus('trakt', err instanceof Error ? err.message : 'Erreur Trakt', 'error');
    }
  };

  const handleInstallAddon = async () => {
    if (!newAddonUrl.trim()) return;
    setStatus('addon', 'Vérification du manifest…', 'info');
    try {
      const addon = await fetchStremioManifest(newAddonUrl);
      onAddAddon(addon);
      setNewAddonUrl('');
      setStatus('addon', `Addon « ${addon.name} » ajouté`, 'success');
    } catch (err) {
      setStatus('addon', err instanceof Error ? err.message : 'Addon invalide', 'error');
    }
  };

  const desktopNative = isDesktopApp();
  const desktopVersion = getDesktopBridge()?.appVersion ?? null;

  const handleCheckUpdate = async () => {
    if (!desktopVersion) return;
    setStatus('update', 'Recherche de mise à jour…', 'info');
    try {
      const info = await checkDesktopUpdate(desktopVersion);
      if (info) {
        setStatus('update', `Nouvelle version v${info.latestVersion} disponible !`, 'success');
        onUpdateFound?.(info);
      } else {
        setStatus('update', `Gemio v${desktopVersion} est à jour ✓`, 'success');
      }
    } catch (err) {
      setStatus('update', err instanceof Error ? err.message : 'Vérification impossible', 'error');
    }
  };
  const playerOptions: {
    id: WebPlayerChoice;
    name: string;
    badge: string;
    desc: string;
    appStoreUrl?: string;
  }[] = [
    ...platformPlayers.map((p) => {
      const isDesktopBrowserVlc = !desktopNative && platform !== 'ios' && p.id === 'vlc';
      return {
        id: p.id as WebPlayerChoice,
        name: desktopNative && p.id === 'default' ? 'Lecteur MPV intégré' : p.name,
        badge:
          desktopNative && p.id === 'default'
            ? 'Recommandé · MKV / 4K / AC3'
            : desktopNative && p.id === 'vlc'
              ? 'Lancement direct 1 clic'
              : isDesktopBrowserVlc
                ? 'Playlist .m3u universelle'
                : p.badge,
        desc:
          desktopNative && p.id === 'default'
            ? 'Lecteur natif embarqué : lit MKV, 4K HDR, AC3/EAC3/DTS et sous-titres avec reprise automatique et Épisode suivant.'
            : desktopNative && p.id === 'vlc'
              ? 'Ouvre directement VLC installé sur votre PC en un clic, sans fichier .m3u.'
              : isDesktopBrowserVlc
                ? 'Télécharge une playlist .m3u ouvrable en un clic par VLC, MPV ou IINA (MKV, AC3, DTS, HDR).'
          : p.description,
        appStoreUrl: platform === 'ios' ? p.appStoreUrl : undefined,
      };
    }),
    {
      id: 'ask',
      name: 'Demander à chaque lecture',
      badge: 'Menu rapide',
      desc: 'Ouvre la feuille de choix du lecteur avant chaque vidéo.',
    },
  ];

  const hasTorBox = Boolean(effectiveSettings.torBoxApiKey.trim());
  const hasAllDebrid = Boolean(effectiveSettings.allDebridApiKey.trim());
  const hasTmdb = Boolean(effectiveSettings.tmdbApiKey.trim());

  if (tasteSubpageOpen) {
    return (
      <TastePreferencesPage
        preferences={settings.tastePreferences}
        onChange={(next) =>
          patchAndNotify(
            { tastePreferences: next, hasCompletedTasteOnboarding: true },
            'Préférences enregistrées',
          )
        }
        onBack={() => {
          setTasteSubpageOpen(false);
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh pt-16 md:pt-20 pb-40 md:pb-20">
      <div className="mx-auto max-w-4xl">
        {/* Header sticky avec accès rapide aux 5 sections */}
        <div className="sticky top-[58px] md:top-[66px] z-30 px-4 pb-3 pt-3 md:px-8 bg-[#0b0b0e]/92 backdrop-blur-xl border-b border-white/[0.06]">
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

          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-0.5">
            {SECTION_LINKS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className="fluid-press shrink-0 rounded-full bg-white/10 px-3.5 py-1.5 text-[0.76rem] font-semibold text-white/85 hover:bg-white/16"
              >
                {sec.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-5 px-4 pt-5 md:px-8">
          {/* Accès dédié : Goûts & Catégories */}
          <button
            type="button"
            onClick={() => {
              setTasteSubpageOpen(true);
              window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
            }}
            className="fluid-press flex w-full items-center justify-between gap-4 rounded-[20px] border border-white/[0.1] bg-[#14141a] p-4 md:p-5 text-left transition-colors hover:border-white/20 hover:bg-[#191922]"
          >
            <div className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E50914]/18 text-[#ff5a63]">
                <SlidersHorizontal className="h-5 w-5" />
              </span>
              <div>
                <div className="text-[1rem] font-bold text-white">Goûts &amp; Catégories</div>
                <div className="mt-0.5 text-[0.8rem] text-white/60">
                  {getTasteSummary(settings.tastePreferences)}
                </div>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-white/50" />
          </button>
          {/* Résumé rapide d'état de configuration */}
          <div className="ios26-surface-card rounded-[20px] px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.78rem]">
            <StatusPill
              ok={activeDebrid === 'alldebrid' ? hasAllDebrid : hasTorBox}
              label={`Débrideur : ${debridProviderLabel(activeDebrid)}`}
              onClick={() => scrollToSection('sec-keys')}
            />
            <StatusPill ok={hasTmdb} label="TMDB" onClick={() => scrollToSection('sec-keys')} />
            <StatusPill
              ok={true}
              label={`Lecteur : ${
                effectiveSettings.playerChoice === 'default'
                  ? 'Intégré'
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
          </div>

          {/* 1. Clés API & Débrideur (TorBox, AllDebrid, TMDB) */}
          <section id="sec-keys" className="scroll-mt-40 ios26-surface-card rounded-[24px] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4.5 w-4.5 text-[#0a84ff]" />
                <h2 className="text-[1.02rem] font-bold text-white">
                  1. Débrideur &amp; Clés API
                </h2>
              </div>

              {/* Sélecteur de débrideur actif */}
              <div className="flex rounded-full bg-black/50 border border-white/10 p-1">
                {(
                  [
                    ['torbox', 'TorBox'],
                    ['alldebrid', 'AllDebrid'],
                  ] as [DebridProvider, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => patchAndNotify({ debridProvider: id }, `Débrideur : ${label}`)}
                    className={`fluid-press rounded-full px-3.5 py-1 text-[0.76rem] font-semibold transition-colors ${
                      effectiveSettings.debridProvider === id
                        ? 'bg-white text-black'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <SecretField
              label="Clé API AllDebrid"
              badge={effectiveSettings.debridProvider === 'alldebrid' ? 'Actif' : undefined}
              value={effectiveSettings.allDebridApiKey}
              onChange={(v) => {
                const patch: Partial<AppSettings> = { allDebridApiKey: v };
                if (v.trim() && !effectiveSettings.torBoxApiKey.trim()) {
                  patch.debridProvider = 'alldebrid';
                }
                onUpdateSettings(patch);
              }}
              placeholder="Collez votre clé API AllDebrid"
              linkLabel="Créer une clé API sur alldebrid.fr/apikeys"
              linkUrl="https://alldebrid.fr/apikeys"
              onTest={testAllDebrid}
              status={statusMap.alldebrid}
            />

            <div className="h-px bg-white/10" />

            <SecretField
              label="Clé API TorBox"
              badge={effectiveSettings.debridProvider === 'torbox' ? 'Actif' : undefined}
              value={effectiveSettings.torBoxApiKey}
              onChange={(v) => {
                const patch: Partial<AppSettings> = { torBoxApiKey: v };
                if (v.trim() && !effectiveSettings.allDebridApiKey.trim()) {
                  patch.debridProvider = 'torbox';
                }
                onUpdateSettings(patch);
              }}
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

          {/* 2. Lecteur vidéo */}
          <section id="sec-player" className="scroll-mt-40 ios26-surface-card rounded-[24px] p-5">
            <div className="flex items-center gap-2">
              {platform === 'ios' ? (
                <Smartphone className="h-4.5 w-4.5 text-[#0a84ff]" />
              ) : (
                <Monitor className="h-4.5 w-4.5 text-[#0a84ff]" />
              )}
              <h2 className="text-[1.02rem] font-bold text-white">
                2. Lecteur vidéo ({platform === 'ios' ? 'iOS & Safari' : 'Web & Desktop'})
              </h2>
            </div>
            <p className="mt-1 text-[0.78rem] text-white/58">
              {desktopNative
                ? 'Lecteur MPV embarqué (recommandé : MKV, 4K HDR, AC3/DTS, reprise auto) ou VLC en 1 clic direct sans .m3u.'
                : platform === 'ios'
                  ? 'Lecteur intégré Safari / AirPlay / PiP ou lecteur iOS gratuit (VLC, Outplayer, Infuse).'
                  : 'Lecteur intégré du navigateur ou playlist .m3u pour VLC / MPV / IINA (recommandé pour MKV & audio AC3/DTS).'}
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
                        e.preventDefault();
                        patchAndNotify(
                          { playerChoice: opt.id },
                          `Lecteur : ${opt.name.split(' ')[0]}`,
                        );
                      }
                    }}
                    className={`fluid-press cursor-pointer rounded-2xl border px-3.5 py-3 transition-colors ${
                      active
                        ? 'border-[#0a84ff] bg-[#0a84ff]/14'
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

            {desktopNative && (
              <div className="mt-4 pt-4 border-t border-white/10 space-y-4">
                <ToggleRow
                  label="Voix claires PC (5.1 → Stéréo)"
                  description="Mixe proprement le 5.1/7.1 en stéréo avec normalisation dynamique (dynaudnorm) pour faire ressortir les dialogues sur PC portable et Surface. Basculable en direct dans le lecteur (bouton Voix ou touche V)."
                  checked={effectiveSettings.voiceBoostEnabled}
                  onChange={(val) =>
                    patchAndNotify(
                      { voiceBoostEnabled: val },
                      val ? 'Voix claires activées' : 'Son original (Home-Cinéma)',
                    )
                  }
                />

                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[0.88rem] font-semibold text-white">
                      Mises à jour Gemio Desktop {desktopVersion ? `(v${desktopVersion})` : ''}
                    </div>
                    <div className="mt-0.5 text-[0.75rem] text-white/55">
                      Vérification automatique au lancement · conserve vos clés API et votre historique.
                    </div>
                    {statusMap.update && (
                      <div className="mt-1.5">
                        <StatusLine status={statusMap.update} />
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCheckUpdate()}
                    className="fluid-press rounded-full bg-white/12 px-4 py-2 text-[0.8rem] font-semibold text-white hover:bg-white/20"
                  >
                    Vérifier maintenant
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 3. Trakt.tv */}
          <section
            id="sec-trakt"
            className="scroll-mt-40 ios26-surface-card rounded-[24px] p-5 space-y-4"
          >
            <div className="type-overline">3. Synchronisation Trakt.tv (optionnel)</div>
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
                  className="rounded-full bg-white/10 px-3 py-1 text-[0.75rem] font-semibold text-white hover:bg-white/18"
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
              <div className="rounded-2xl bg-[#0a84ff]/15 border border-[#0a84ff]/35 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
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
                <button
                  type="button"
                  onClick={() => {
                    setTraktCode(null);
                    setStatus('trakt', 'Appairage annulé.', 'info');
                  }}
                  className="rounded-full bg-white/10 px-3.5 py-1.5 text-[0.76rem] font-semibold text-white hover:bg-white/18"
                >
                  Annuler
                </button>
              </div>
            )}

            {statusMap.trakt && <StatusLine status={statusMap.trakt} />}
          </section>

          {/* 4. Addons Stremio */}
          <section
            id="sec-addons"
            className="scroll-mt-40 ios26-surface-card rounded-[24px] p-5 space-y-4"
          >
            <div className="type-overline">4. Addons Stremio (Option B Souveraine)</div>

            <div className="space-y-2.5">
              {addons.map((addon) => (
                <div
                  key={addon.baseUrl}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[0.88rem] font-semibold text-white">
                      {addon.name}
                    </div>
                    <div className="truncate text-[0.72rem] text-white/45">{addon.baseUrl}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <IosSwitch
                      checked={addon.enabled}
                      label={`Activer ${addon.name}`}
                      onChange={(checked) => onToggleAddon(addon.baseUrl, checked)}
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
                className="flex-1 rounded-2xl bg-black/45 border border-white/12 px-3.5 py-2 text-[0.82rem] text-white focus:border-[#0a84ff] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleInstallAddon()}
                className="fluid-press inline-flex items-center gap-1 rounded-2xl bg-white px-4 py-2 text-[0.82rem] font-bold text-black hover:bg-white/92"
              >
                <Plus className="h-4 w-4" />
                Ajouter
              </button>
            </div>
            {statusMap.addon && <StatusLine status={statusMap.addon} />}
          </section>

          {/* 5. Qualité & Langues */}
          <section
            id="sec-quality"
            className="scroll-mt-40 ios26-surface-card rounded-[24px] p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#0a84ff]" />
              <h2 className="text-[1.02rem] font-bold text-white">5. Qualité &amp; Langues</h2>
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
                    className={`fluid-press rounded-full px-3.5 py-1.5 text-[0.76rem] font-semibold ${
                      effectiveSettings.minResolution === res
                        ? 'bg-white text-black'
                        : 'bg-white/10 text-white/75 hover:bg-white/16'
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
    </div>
  );
}

function StatusLine({ status }: { status: StatusMessage }) {
  const colorClass =
    status.tone === 'error'
      ? 'text-[#ff6961]'
      : status.tone === 'success'
        ? 'text-[#30d158]'
        : 'text-[#64d2ff]';
  return <div className={`text-[0.76rem] font-medium ${colorClass}`}>{status.text}</div>;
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
  badge,
  value,
  onChange,
  placeholder,
  linkLabel,
  linkUrl,
  onTest,
  status,
}: {
  label: string;
  badge?: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  linkLabel?: string;
  linkUrl?: string;
  onTest?: () => void;
  status?: StatusMessage;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <label className="block text-[0.86rem] font-semibold text-white">{label}</label>
        {badge && (
          <span className="rounded-full bg-[#0a84ff]/20 px-2 py-0.5 text-[0.66rem] font-semibold text-[#64d2ff]">
            {badge}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <input
            type={visible ? 'text' : 'password'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-2xl bg-black/45 border border-white/12 pl-3.5 pr-10 py-2.5 text-[0.84rem] text-white placeholder-white/35 focus:border-[#0a84ff] focus:outline-none"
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

      {status && <StatusLine status={status} />}
    </div>
  );
}

function IosSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (val: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative flex h-7 w-12 shrink-0 items-center rounded-full p-[3px] transition-colors ${
        checked ? 'bg-[#30d158]' : 'bg-white/20'
      }`}
    >
      <span
        className={`block h-[22px] w-[22px] rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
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
      <IosSwitch checked={checked} label={label} onChange={onChange} />
    </div>
  );
}
