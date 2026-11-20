import { useCallback, useEffect, useState } from 'react';
import { Cloud, Loader2, Play, RefreshCw, Trash2 } from 'lucide-react';
import {
  deleteAllDebridMagnet,
  getMyAllDebridMagnets,
  resolveStreamUrlForAllDebridMagnet,
} from '../api/alldebrid.ts';
import {
  deleteTorBoxTorrent,
  getMyTorBoxTorrents,
  resolveStreamUrlForTorBoxTorrent,
} from '../api/torbox.ts';
import { ContinueWatchingCard, PosterCard } from '../components/MediaCards.tsx';
import { formatBytes } from '../engine/streamParser.ts';
import { launchIosExternalPlayer } from '../engine/iosPlayers.ts';
import type {
  AppSettings,
  MediaItem,
  ResolvedPlayback,
  TorBoxTorrent,
  WatchProgressEntry,
} from '../types/models.ts';

type LibraryTab = 'favorites' | 'history' | 'cloud';

interface LibraryScreenProps {
  settings: AppSettings;
  favorites: MediaItem[];
  progress: WatchProgressEntry[];
  onSelectMedia: (item: MediaItem) => void;
  onPlayCloudStream: (playback: ResolvedPlayback) => void;
  onOpenCloudFallback: (playback: ResolvedPlayback) => void;
}

export function LibraryScreen({
  settings,
  favorites,
  progress,
  onSelectMedia,
  onPlayCloudStream,
  onOpenCloudFallback,
}: LibraryScreenProps) {
  const [tab, setTab] = useState<LibraryTab>('favorites');
  const [torrents, setTorrents] = useState<TorBoxTorrent[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadCloud = useCallback(async () => {
    const tbKey = settings.torBoxApiKey.trim();
    const adKey = settings.allDebridApiKey.trim();
    if (!tbKey && !adKey) {
      setTorrents([]);
      return;
    }
    setLoadingCloud(true);
    setCloudError(null);
    const combined: TorBoxTorrent[] = [];
    const errors: string[] = [];

    if (tbKey) {
      try {
        const tbList = await getMyTorBoxTorrents(tbKey);
        combined.push(...tbList.map((t) => ({ ...t, debridProvider: 'TORBOX' as const })));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Erreur Cloud TorBox');
      }
    }
    if (adKey) {
      try {
        const adList = await getMyAllDebridMagnets(adKey);
        combined.push(...adList.map((t) => ({ ...t, debridProvider: 'ALLDEBRID' as const })));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Erreur Cloud AllDebrid');
      }
    }

    setTorrents(combined);
    if (combined.length === 0 && errors.length > 0) {
      setCloudError(errors.join(' · '));
    }
    setLoadingCloud(false);
  }, [settings.allDebridApiKey, settings.torBoxApiKey]);

  useEffect(() => {
    if (tab === 'cloud') {
      void loadCloud();
    }
  }, [loadCloud, tab]);

  const handlePlayTorrent = async (t: TorBoxTorrent) => {
    setBusyId(t.id);
    setCloudError(null);
    try {
      const isAllDebrid = t.debridProvider === 'ALLDEBRID';
      const resolved = isAllDebrid
        ? await resolveStreamUrlForAllDebridMagnet(settings.allDebridApiKey, t.id)
        : await resolveStreamUrlForTorBoxTorrent(settings.torBoxApiKey, t.id);
      const badgeLabel = isAllDebrid ? 'Cloud AllDebrid' : 'Cloud TorBox';
      const playback: ResolvedPlayback = {
        streamUrl: resolved.streamUrl,
        title: t.name,
        subtitle: `${badgeLabel} · ${formatBytes(t.sizeBytes)}`,
        torrentId: resolved.torrentId,
        fileId: resolved.fileId,
        infoHash: t.hash,
        isFromCache: t.cached,
        debridProvider: t.debridProvider ?? 'TORBOX',
        source: {
          id: `cloud:${t.debridProvider ?? 'TORBOX'}:${t.id}`,
          rawTitle: t.name,
          fileName: t.name,
          provider: 'TORRENTIO',
          providerBadge: badgeLabel,
          canDownloadOffline: true,
          infoHash: t.hash,
          magnetUrl: null,
          torrentFileUrl: null,
          directStreamUrl: resolved.streamUrl,
          fileIdx: null,
          resolution: 1080,
          resolutionLabel: 'Cloud',
          hdrTag: null,
          videoCodec: null,
          sourceReleaseType: null,
          sizeBytes: t.sizeBytes,
          formattedSize: formatBytes(t.sizeBytes),
          seeders: 0,
          audio: {
            variant: 'UNKNOWN',
            priority: 0,
            flags: [],
            label: 'Non précisé',
            codec: null,
            isFrenchAudio: false,
          },
          subtitles: {
            flags: [],
            label: 'Non précisé',
            hasFrench: false,
            hasEnglish: false,
            isKnown: false,
          },
          isCachedOnTorBox: !isAllDebrid,
          isCachedOnAllDebrid: isAllDebrid,
          isRecommendedForNetwork: false,
          estimatedBitrateMbps: null,
          score: 0,
        },
      };

      if (settings.playerChoice === 'ask') {
        onOpenCloudFallback(playback);
      } else if (settings.playerChoice === 'default') {
        onPlayCloudStream(playback);
      } else {
        launchIosExternalPlayer(settings.playerChoice, playback.streamUrl, playback.title);
      }
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Lecture impossible');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTorrent = async (t: TorBoxTorrent) => {
    setBusyId(t.id);
    try {
      if (t.debridProvider === 'ALLDEBRID') {
        await deleteAllDebridMagnet(settings.allDebridApiKey, t.id);
      } else {
        await deleteTorBoxTorrent(settings.torBoxApiKey, t.id);
      }
      setTorrents((prev) =>
        prev.filter((item) => !(item.id === t.id && item.debridProvider === t.debridProvider)),
      );
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Suppression impossible');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-dvh pb-32 md:pb-12">
      <div className="safe-top sticky top-0 z-30 px-4 pb-3 pt-3 md:px-8 bg-[#06070b]/90 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <h1 className="type-display text-white">Bibliothèque</h1>
          {tab === 'cloud' && (
            <button
              type="button"
              onClick={() => void loadCloud()}
              aria-label="Actualiser le cloud TorBox"
              className="fluid-press ios26-glass-clear flex h-10 w-10 items-center justify-center rounded-full text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loadingCloud ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        <div className="mt-3 flex rounded-full bg-white/[0.08] p-1 max-w-md">
          {(
            [
              ['favorites', 'Ma Liste'],
              ['history', 'Historique'],
              ['cloud', 'Cloud Débrideur'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`fluid-press flex-1 rounded-full py-2 text-[0.8rem] font-semibold transition-colors ${
                tab === id ? 'bg-white text-[#06070b]' : 'text-white/70 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 pt-4 md:px-8">
        {tab === 'favorites' && (
          <>
            {favorites.length === 0 ? (
              <div className="ios26-surface-card rounded-3xl p-8 text-center text-[0.9rem] text-white/60 max-w-lg">
                Votre liste est vide. Ajoutez des films, séries ou animés depuis leur fiche.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {favorites.map((item) => (
                  <PosterCard
                    key={`${item.mediaType}:${item.id}`}
                    item={item}
                    widthClass="w-full"
                    onClick={() => onSelectMedia(item)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'history' && (
          <>
            {progress.length === 0 ? (
              <div className="ios26-surface-card rounded-3xl p-8 text-center text-[0.9rem] text-white/60 max-w-lg">
                Aucune lecture récente enregistrée sur cet appareil.
              </div>
            ) : (
              <div className="flex flex-wrap gap-4">
                {progress.map((entry) => (
                  <ContinueWatchingCard
                    key={entry.key}
                    entry={entry}
                    onClick={() =>
                      onSelectMedia({
                        id: entry.tmdbId,
                        mediaType: entry.mediaType,
                        title: entry.title,
                        originalTitle: entry.title,
                        overview: '',
                        posterPath: entry.posterPath,
                        backdropPath: entry.backdropPath,
                        releaseYear: null,
                        voteAverage: 0,
                        genreIds: [],
                        originalLanguage: null,
                      })
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'cloud' && (
          <div className="space-y-3 max-w-3xl">
            {!settings.torBoxApiKey.trim() && !settings.allDebridApiKey.trim() && (
              <div className="ios26-surface-card rounded-3xl p-6 text-[0.88rem] text-white/70">
                Ajoutez votre clé API TorBox ou AllDebrid dans <strong>Réglages</strong> pour gérer votre cloud.
              </div>
            )}

            {cloudError && (
              <div className="rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 px-4 py-3 text-[0.84rem] text-[#ff938c]">
                {cloudError}
              </div>
            )}

            {loadingCloud ? (
              <div className="flex items-center justify-center py-12 text-white/60">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Chargement du Cloud TorBox / AllDebrid...
              </div>
            ) : (
              torrents.map((t) => (
                <div
                  key={`${t.debridProvider ?? 'TORBOX'}:${t.id}`}
                  className="ios26-surface-card rounded-[22px] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Cloud className="h-4 w-4 shrink-0 text-[#64d2ff]" />
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[0.68rem] font-semibold text-white/80">
                        {t.debridProvider === 'ALLDEBRID' ? 'AllDebrid' : 'TorBox'}
                      </span>
                      <div className="truncate text-[0.9rem] font-bold text-white">{t.name}</div>
                    </div>
                    <div className="mt-1 text-[0.76rem] text-white/55">
                      {formatBytes(t.sizeBytes)} · {Math.round(t.progress * 100)}% ·{' '}
                      {t.downloadState}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => void handlePlayTorrent(t)}
                      className="fluid-press inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.82rem] font-bold text-[#06070b]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Lire
                    </button>
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => void handleDeleteTorrent(t)}
                      aria-label="Supprimer du cloud"
                      className="fluid-press flex h-9 w-9 items-center justify-center rounded-full bg-[#ff453a]/18 text-[#ff6961]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
