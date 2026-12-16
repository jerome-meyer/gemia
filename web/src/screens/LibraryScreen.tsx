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
import { ConfirmSheet, ContinueWatchingCard, PosterCard } from '../components/MediaCards.tsx';
import { launchIosExternalPlayer } from '../engine/iosPlayers.ts';
import { formatBytes } from '../engine/streamParser.ts';
import { getActiveDebridApiKey, resolveActiveDebridProvider } from '../store/useGemioStore.ts';
import {
  debridProviderLabel,
  type AppSettings,
  type DebridTorrent,
  type MediaItem,
  type ResolvedPlayback,
  type WatchProgressEntry,
} from '../types/models.ts';

type LibraryTab = 'favorites' | 'history' | 'cloud';

interface LibraryScreenProps {
  settings: AppSettings;
  favorites: MediaItem[];
  progress: WatchProgressEntry[];
  onSelectMedia: (
    item: MediaItem,
    initialSeason?: number | null,
    initialEpisode?: number | null,
  ) => void;
  onRemoveProgress?: (key: string) => void;
  onPlayCloudStream: (playback: ResolvedPlayback) => void;
  onOpenCloudFallback: (playback: ResolvedPlayback) => void;
}

export function LibraryScreen({
  settings,
  favorites,
  progress,
  onSelectMedia,
  onRemoveProgress,
  onPlayCloudStream,
  onOpenCloudFallback,
}: LibraryScreenProps) {
  const [tab, setTab] = useState<LibraryTab>('favorites');
  const [torrents, setTorrents] = useState<DebridTorrent[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DebridTorrent | null>(null);

  const activeProvider = resolveActiveDebridProvider(settings);
  const activeKey = getActiveDebridApiKey(settings);
  const providerLabel = debridProviderLabel(activeProvider);

  const loadCloud = useCallback(async () => {
    if (!activeKey) {
      setTorrents([]);
      return;
    }
    setLoadingCloud(true);
    setCloudError(null);
    try {
      if (activeProvider === 'alldebrid') {
        const list = await getMyAllDebridMagnets(activeKey);
        setTorrents(list);
      } else {
        const list = await getMyTorBoxTorrents(activeKey);
        setTorrents(
          list.map((t) => ({
            id: t.id,
            hash: t.hash,
            name: t.name,
            sizeBytes: t.sizeBytes,
            progress: t.progress,
            downloadState: t.downloadState,
            ready: t.cached || t.progress >= 1,
            provider: 'torbox',
          })),
        );
      }
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : `Erreur Cloud ${providerLabel}`);
    } finally {
      setLoadingCloud(false);
    }
  }, [activeKey, activeProvider, providerLabel]);

  useEffect(() => {
    if (tab === 'cloud') {
      void loadCloud();
    }
  }, [loadCloud, tab]);

  const handlePlayTorrent = async (t: DebridTorrent) => {
    setBusyId(t.id);
    setCloudError(null);
    try {
      let streamUrl: string;
      let fileId: number | undefined;

      if (t.provider === 'alldebrid') {
        const res = await resolveStreamUrlForAllDebridMagnet(settings.allDebridApiKey, t.id);
        streamUrl = res.streamUrl;
      } else {
        const res = await resolveStreamUrlForTorBoxTorrent(settings.torBoxApiKey, t.id);
        streamUrl = res.streamUrl;
        fileId = res.fileId;
      }

      const playback: ResolvedPlayback = {
        streamUrl,
        title: t.name,
        subtitle: `Cloud ${debridProviderLabel(t.provider)} · ${formatBytes(t.sizeBytes)}`,
        torrentId: t.id,
        fileId,
        infoHash: t.hash,
        isFromCache: t.ready,
        source: {
          id: `cloud:${t.provider}:${t.id}`,
          rawTitle: t.name,
          fileName: t.name,
          provider: 'TORRENTIO',
          providerBadge: `Cloud ${debridProviderLabel(t.provider)}`,
          canDownloadOffline: true,
          infoHash: t.hash,
          magnetUrl: null,
          directStreamUrl: streamUrl,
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
          isCachedOnDebrid: true,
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

  const confirmDeleteTorrent = async (torrent: DebridTorrent) => {
    setPendingDelete(null);
    setBusyId(torrent.id);
    try {
      if (torrent.provider === 'alldebrid') {
        await deleteAllDebridMagnet(settings.allDebridApiKey, torrent.id);
      } else {
        await deleteTorBoxTorrent(settings.torBoxApiKey, torrent.id);
      }
      setTorrents((prev) => prev.filter((t) => t.id !== torrent.id));
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Suppression impossible');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-dvh pt-16 md:pt-20 pb-32 md:pb-14">
      <div className="mx-auto max-w-[1600px]">
        <div className="px-4 pb-3.5 pt-3 md:px-10">
          <div className="flex items-center justify-between gap-3">
            <h1 className="type-display text-white">Bibliothèque</h1>
            {tab === 'cloud' && (
              <button
                type="button"
                onClick={() => void loadCloud()}
                disabled={loadingCloud}
                aria-label={`Actualiser le cloud ${providerLabel}`}
                className="fluid-press ios26-glass-clear flex h-10 w-10 items-center justify-center rounded-full text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loadingCloud ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>

          <div className="mt-3 flex rounded-full bg-[#1c1c1e] border border-white/[0.08] p-1 max-w-md">
            {(
              [
                ['favorites', `Ma Liste (${favorites.length})`],
                ['history', 'Historique'],
                ['cloud', `Cloud ${providerLabel}`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`fluid-press flex-1 rounded-full py-2 text-[0.8rem] font-semibold transition-colors ${
                  tab === id ? 'bg-white text-black' : 'text-white/68 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 pt-5 md:px-8">
          {tab === 'favorites' && (
            <>
              {favorites.length === 0 ? (
                <div className="ios26-surface-card rounded-3xl p-8 text-center text-[0.9rem] text-white/60 max-w-lg">
                  Votre liste est vide. Ajoutez des films, séries ou animés depuis leur fiche.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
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
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {progress.map((entry) => (
                    <ContinueWatchingCard
                      key={entry.key}
                      entry={entry}
                      widthClass="w-full"
                      onRemove={onRemoveProgress ? () => onRemoveProgress(entry.key) : undefined}
                      onClick={() =>
                        onSelectMedia(
                          {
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
                          },
                          entry.season,
                          entry.episode,
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'cloud' && (
            <div className="space-y-3 max-w-4xl">
              {!activeKey && (
                <div className="ios26-surface-card rounded-3xl p-6 text-[0.88rem] text-white/70">
                  Ajoutez votre clé API <strong>{providerLabel}</strong> dans{' '}
                  <strong>Réglages</strong> pour gérer votre cloud.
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
                  Chargement du Cloud {providerLabel}…
                </div>
              ) : torrents.length === 0 && activeKey ? (
                <div className="ios26-surface-card rounded-3xl p-8 text-center text-[0.9rem] text-white/60 max-w-lg">
                  Aucun torrent présent dans votre Cloud {providerLabel}.
                </div>
              ) : (
                torrents.map((t) => (
                  <div
                    key={`${t.provider}:${t.id}`}
                    className="ios26-surface-card rounded-[20px] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Cloud className="h-4 w-4 shrink-0 text-[#64d2ff]" />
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
                        className="fluid-press inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[0.82rem] font-bold text-black hover:bg-white/92 disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Lire
                      </button>
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => setPendingDelete(t)}
                        aria-label={`Supprimer de ${providerLabel}`}
                        className="fluid-press flex h-9 w-9 items-center justify-center rounded-full bg-[#ff453a]/18 text-[#ff6961] hover:bg-[#ff453a]/28 disabled:opacity-50"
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

      <ConfirmSheet
        open={Boolean(pendingDelete)}
        title={`Supprimer du Cloud ${providerLabel} ?`}
        subtitle="Action irréversible"
        message={`Le torrent « ${pendingDelete?.name ?? ''} » sera définitivement supprimé de votre compte ${providerLabel}.`}
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void confirmDeleteTorrent(pendingDelete);
        }}
      />
    </div>
  );
}
