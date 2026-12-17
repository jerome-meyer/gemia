import { Film, Star } from 'lucide-react';
import { tmdbPoster, type MediaItem } from '../types/models.ts';
import { HorizontalShelf } from './HorizontalShelf.tsx';

interface TopTenShelfProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  onSelect: (item: MediaItem) => void;
}

export function TopTenShelf({ title, subtitle, items, onSelect }: TopTenShelfProps) {
  if (items.length === 0) return null;
  const top = items.slice(0, 10);

  return (
    <HorizontalShelf
      title={title}
      subtitle={subtitle}
      contentClassName="px-4 md:px-10"
    >
      {top.map((item, idx) => {
        const rank = idx + 1;
        const poster = tmdbPoster(item.posterPath);
        return (
          <button
            key={`top10:${item.mediaType}:${item.id}`}
            type="button"
            onClick={() => onSelect(item)}
            className="fluid-press group relative flex shrink-0 items-end text-left pl-10 sm:pl-14 lg:pl-16 pr-2 pt-2"
            aria-label={`Numéro ${rank} : ${item.title}`}
          >
            {/* Chiffre monumental Netflix placé derrière le bord gauche de l'affiche */}
            <span
              aria-hidden="true"
              className={`netflix-rank-glyph pointer-events-none absolute bottom-8 z-0 ${
                rank === 10 ? '-left-2 sm:-left-1 lg:-left-2 tracking-[-0.09em]' : 'left-0 sm:left-1'
              }`}
            >
              {rank}
            </span>

            <div className="relative z-10 w-[140px] sm:w-[168px] md:w-[186px] lg:w-[214px] xl:w-[228px]">
              <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[12px] bg-[#18181e] ring-1 ring-white/14 shadow-[0_14px_30px_rgba(0,0,0,0.75)] transition-all duration-200 group-hover:scale-[1.035] group-hover:ring-white/35">
                {poster ? (
                  <img
                    src={poster}
                    alt={item.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#1e1e26] p-3 text-center">
                    <Film className="h-6 w-6 text-white/35" />
                    <span className="line-clamp-3 text-[0.78rem] font-semibold text-white/70">
                      {item.title}
                    </span>
                  </div>
                )}

                <span className="absolute left-2.5 top-2.5 rounded bg-[#E50914] px-2 py-0.5 text-[0.66rem] font-extrabold tracking-wide text-white shadow">
                  TOP {rank}
                </span>

                {item.voteAverage > 0 && (
                  <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 text-[0.72rem] font-bold text-white backdrop-blur-md">
                    <Star className="h-3 w-3 fill-[#f5c518] text-[#f5c518]" />
                    <span>{item.voteAverage.toFixed(1)}</span>
                  </div>
                )}
              </div>
              <div className="mt-2.5 truncate text-[0.88rem] lg:text-[0.94rem] font-semibold text-white/92">
                {item.title}
              </div>
            </div>
          </button>
        );
      })}
    </HorizontalShelf>
  );
}
