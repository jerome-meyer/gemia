import { useEffect, useRef, useState } from 'react';
import { Bookmark, Dices, Home, Search, Settings, X } from 'lucide-react';
import type { CatalogCategory } from '../api/catalogCurator.ts';
import type { NavTab } from './LiquidGlassNav.tsx';

interface NetflixHeaderProps {
  activeTab: NavTab;
  activeCategory: CatalogCategory;
  visibleCategories: CatalogCategory[];
  searchQuery: string;
  isConfigured: boolean;
  recommenderOpen?: boolean;
  hideMobileBottomBar?: boolean;
  onSelectCategory: (category: CatalogCategory) => void;
  onSelectTab: (tab: NavTab) => void;
  onSearchQueryChange: (q: string) => void;
  onOpenRecommender: () => void;
}

const CATEGORY_LINKS: { id: CatalogCategory; label: string }[] = [
  { id: 'ALL', label: 'Accueil' },
  { id: 'MOVIE', label: 'Films' },
  { id: 'TV', label: 'Séries' },
  { id: 'ANIME', label: 'Animés' },
];

export function NetflixHeader({
  activeTab,
  activeCategory,
  visibleCategories,
  searchQuery,
  isConfigured,
  recommenderOpen = false,
  hideMobileBottomBar = false,
  onSelectCategory,
  onSelectTab,
  onSearchQueryChange,
  onOpenRecommender,
}: NetflixHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const visibleCategoryLinks = CATEGORY_LINKS.filter((c) => visibleCategories.includes(c.id));

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Raccourci clavier '/' pour focus immédiat sur la barre de recherche du haut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
        if (activeTab !== 'search') onSelectTab('search');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, onSelectTab]);

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
          scrolled || activeTab !== 'home'
            ? 'bg-[#0b0b0e]/95 backdrop-blur-xl border-b border-white/[0.08] shadow-[0_10px_30px_rgba(0,0,0,0.65)]'
            : 'bg-gradient-to-b from-[#0b0b0e]/92 via-[#0b0b0e]/55 to-transparent'
        }`}
      >
        <div className="safe-top mx-auto flex max-w-[1600px] items-center gap-3 px-4 pb-2.5 pt-2.5 md:gap-7 md:px-10 md:py-3.5">
          {/* Wordmark Cinéma GEMIO */}
          <button
            type="button"
            onClick={() => onSelectCategory(visibleCategories[0] ?? 'ALL')}
            className="fluid-press shrink-0 text-left"
            aria-label="Gemio Accueil"
          >
            <span className="font-cinema-brand text-[1.85rem] md:text-[2.2rem] leading-none text-[#E50914] drop-shadow-[0_2px_10px_rgba(229,9,20,0.35)]">
              GEMIO
            </span>
          </button>

          {/* Navigation Catégories style Netflix (Desktop) */}
          <nav
            aria-label="Catégories catalogue"
            className="hidden lg:flex items-center gap-1"
          >
            {visibleCategoryLinks.map((cat) => {
              const selected = activeTab === 'home' && activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`fluid-press relative rounded-lg px-3.5 py-2 text-[0.9rem] transition-colors ${
                    selected
                      ? 'font-bold text-white'
                      : 'font-medium text-white/70 hover:text-white'
                  }`}
                >
                  {cat.label}
                  {selected && (
                    <span className="absolute inset-x-3.5 -bottom-0.5 h-[2.5px] rounded-full bg-[#E50914]" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onSelectTab('library')}
              className={`fluid-press relative rounded-lg px-3.5 py-2 text-[0.9rem] transition-colors ${
                activeTab === 'library'
                  ? 'font-bold text-white'
                  : 'font-medium text-white/70 hover:text-white'
              }`}
            >
              Ma Liste &amp; Cloud
              {activeTab === 'library' && (
                <span className="absolute inset-x-3.5 -bottom-0.5 h-[2.5px] rounded-full bg-[#E50914]" />
              )}
            </button>
          </nav>

          {/* Barre de recherche EN HAUT (toujours accessible mobile + desktop) */}
          <div className="ml-auto flex flex-1 max-w-md items-center gap-2 md:flex-initial md:w-[310px] xl:w-[360px]">
            <div
              className={`flex flex-1 items-center gap-2 rounded-full px-3.5 py-2 transition-all ${
                activeTab === 'search' || searchQuery.length > 0
                  ? 'bg-[#18181f] ring-1 ring-white/35'
                  : 'bg-black/55 hover:bg-[#18181f]/90 ring-1 ring-white/15 backdrop-blur-md'
              }`}
            >
              <Search className="h-4 w-4 shrink-0 text-white/70" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => {
                  if (activeTab !== 'search') onSelectTab('search');
                }}
                onChange={(e) => {
                  onSearchQueryChange(e.target.value);
                  if (activeTab !== 'search') onSelectTab('search');
                }}
                placeholder="Rechercher un titre…"
                aria-label="Rechercher un film, une série ou un animé"
                className="w-full bg-transparent text-[0.85rem] text-white placeholder:text-white/45 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchQueryChange('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Effacer la recherche"
                  className="text-white/60 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Bouton « Propose-moi » + Réglages */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onOpenRecommender}
              className="fluid-press inline-flex h-9 md:h-10 items-center gap-1.5 rounded-full bg-[#E50914] px-3.5 md:px-4 text-[0.82rem] font-bold text-white shadow-[0_6px_20px_-4px_rgba(229,9,20,0.65)] hover:bg-[#f40612]"
              title="Propose-moi un film, une série ou un animé"
            >
              <Dices className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Propose-moi</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('library')}
              aria-label="Ma Liste et Cloud"
              title="Ma Liste & Cloud"
              className={`fluid-press hidden md:flex lg:hidden h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                activeTab === 'library'
                  ? 'bg-white text-black border-white'
                  : 'bg-white/[0.07] text-white border-white/12 hover:bg-white/14'
              }`}
            >
              <Bookmark className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              aria-label="Réglages"
              title="Réglages API & Lecteurs"
              className={`fluid-press relative hidden md:flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                activeTab === 'settings'
                  ? 'bg-white text-black border-white'
                  : 'bg-white/[0.07] text-white border-white/12 hover:bg-white/14'
              }`}
            >
              <Settings className="h-4.5 w-4.5" />
              {isConfigured && activeTab !== 'settings' && (
                <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-[#2ecc71] ring-2 ring-[#0b0b0e]" />
              )}
            </button>
          </div>
        </div>

        {/* Pilules de filtre Films / Séries / Animés sur Mobile & Tablette */}
        {activeTab === 'home' && visibleCategoryLinks.length > 1 && (
          <div className="lg:hidden no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-2.5">
            {visibleCategoryLinks.map((cat) => {
              const selected = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`fluid-press shrink-0 rounded-full px-3.5 py-1 text-[0.78rem] font-semibold transition-colors ${
                    selected
                      ? 'bg-white text-black'
                      : 'bg-white/[0.08] text-white/80 border border-white/12 hover:bg-white/14'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Barre inférieure Mobile (< md) ergonomique */}
      {!hideMobileBottomBar && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0b0b0e]/95 backdrop-blur-xl safe-bottom">
          <nav
            aria-label="Navigation mobile"
            className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pt-1.5"
          >
            <MobileNavButton
              label="Accueil"
              active={!recommenderOpen && activeTab === 'home'}
              onClick={() => onSelectTab('home')}
            >
              <Home className="h-5 w-5" />
            </MobileNavButton>

            <MobileNavButton
              label="Recherche"
              active={!recommenderOpen && activeTab === 'search'}
              onClick={() => {
                onSelectTab('search');
                setTimeout(() => searchInputRef.current?.focus(), 80);
              }}
            >
              <Search className="h-5 w-5" />
            </MobileNavButton>

            <MobileNavButton
              label="Surprise"
              active={recommenderOpen}
              onClick={onOpenRecommender}
            >
              <Dices className="h-5 w-5" />
            </MobileNavButton>

            <MobileNavButton
              label="Ma Liste"
              active={!recommenderOpen && activeTab === 'library'}
              onClick={() => onSelectTab('library')}
            >
              <Bookmark className="h-5 w-5" />
            </MobileNavButton>

            <MobileNavButton
              label="Réglages"
              active={!recommenderOpen && activeTab === 'settings'}
              onClick={() => onSelectTab('settings')}
            >
              <Settings className="h-5 w-5" />
            </MobileNavButton>
          </nav>
        </div>
      )}
    </>
  );
}

function MobileNavButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fluid-press flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 ${
        active ? 'text-white' : 'text-white/50 hover:text-white/80'
      }`}
    >
      {children}
      <span className="text-[0.65rem] font-semibold tracking-[-0.01em]">{label}</span>
    </button>
  );
}
