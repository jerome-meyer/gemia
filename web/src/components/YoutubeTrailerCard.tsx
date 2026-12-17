import { useEffect, useState } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';
import type { TrailerVideo } from '../types/models.ts';

interface YoutubeTrailerCardProps {
  trailer: TrailerVideo;
  sectionLabel: string;
  fallbackBackdrop?: string | null;
}

function languageLabel(code: string | null): string | null {
  if (!code) return null;
  const lc = code.toLowerCase();
  if (lc === 'fr') return 'FR';
  if (lc === 'en') return 'VO';
  if (lc === 'ja') return 'VO JP';
  return lc.toUpperCase();
}

export function YoutubeTrailerCard({
  trailer,
  sectionLabel,
  fallbackBackdrop = null,
}: YoutubeTrailerCardProps) {
  const [playing, setPlaying] = useState(false);
  const [thumbFallback, setThumbFallback] = useState(false);

  // Stoppe et réinitialise le lecteur dès qu'on change de saison ou de vidéo
  useEffect(() => {
    setPlaying(false);
    setThumbFallback(false);
  }, [trailer.youtubeKey]);

  const ytWatchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.youtubeKey)}`;
  const ytEmbedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.youtubeKey)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  const thumbUrl = thumbFallback
    ? fallbackBackdrop
    : `https://i.ytimg.com/vi/${encodeURIComponent(trailer.youtubeKey)}/hqdefault.jpg`;
  const lang = languageLabel(trailer.language);

  return (
    <div className="w-full max-w-2xl space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-[0.95rem] font-bold text-white truncate">{sectionLabel}</h3>
          {lang && (
            <span className="shrink-0 rounded bg-white/12 px-1.5 py-0.5 text-[0.66rem] font-bold text-white/80">
              {lang}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={ytWatchUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-[0.72rem] font-semibold text-white/75 hover:bg-white/14 hover:text-white transition-colors"
            title="Ouvrir sur YouTube"
          >
            <span>YouTube</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          {playing && (
            <button
              type="button"
              onClick={() => setPlaying(false)}
              aria-label="Fermer le lecteur YouTube"
              className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[0.72rem] font-semibold text-white hover:bg-white/20 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              <span>Fermer</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#121218] ring-1 ring-white/12 shadow-[0_14px_36px_rgba(0,0,0,0.55)]">
        {playing ? (
          <iframe
            key={trailer.youtubeKey}
            src={ytEmbedUrl}
            title={trailer.name}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={`Lire la bande-annonce : ${trailer.name}`}
            className="group relative flex h-full w-full items-center justify-center text-left"
          >
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={trailer.name}
                loading="lazy"
                onError={() => setThumbFallback(true)}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="absolute inset-0 h-full w-full bg-gradient-to-br from-[#20202b] to-[#111117]" />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/15" />

            <span className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full bg-[#E50914] text-white shadow-[0_10px_28px_rgba(229,9,20,0.55)] ring-1 ring-white/25 transition-transform duration-200 group-hover:scale-110">
              <Play className="h-6 w-6 fill-current ml-0.5" />
            </span>

            <div className="absolute inset-x-4 bottom-3 z-10 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-[0.86rem] font-bold text-white drop-shadow">
                  {trailer.name}
                </div>
                <div className="text-[0.72rem] text-white/70">
                  Cliquer pour lancer la bande-annonce
                </div>
              </div>
            </div>
          </button>
        )}
      </div>
    </div>
  );
}
