import { motion } from 'motion/react';
import { Bookmark, Compass, Search, Settings } from 'lucide-react';

export type NavTab = 'home' | 'library' | 'settings' | 'search';

interface LiquidGlassNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  hideMobileBar?: boolean;
}

const MAIN_TABS: { id: Exclude<NavTab, 'search'>; label: string; icon: typeof Compass }[] = [
  { id: 'home', label: 'Explorer', icon: Compass },
  { id: 'library', label: 'Biblio', icon: Bookmark },
  { id: 'settings', label: 'Réglages', icon: Settings },
];

const NAV_SPRING = { type: 'spring' as const, bounce: 0, duration: 0.34 };

export function LiquidGlassNav({
  activeTab,
  onSelectTab,
  hideMobileBar = false,
}: LiquidGlassNavProps) {
  return (
    <>
      {/* Desktop / iPad Landscape Liquid Glass Sidebar */}
      <aside className="hidden md:flex fixed inset-y-4 left-4 z-40 w-[232px] flex-col rounded-[26px] ios26-glass-regular p-4">
        <div className="mb-6 flex items-center gap-3 px-2 pt-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-[14px] bg-[#0a84ff] text-white shadow-[0_8px_20px_-6px_rgba(10,132,255,0.75)]">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[1.05rem] font-bold tracking-[-0.02em] text-white">Gemio</div>
            <div className="text-[0.7rem] font-medium text-white/50">Web &amp; iOS</div>
          </div>
        </div>

        <nav className="flex flex-col gap-1" aria-label="Navigation principale">
          {[...MAIN_TABS, { id: 'search' as const, label: 'Recherche', icon: Search }].map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`fluid-press relative flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-[0.92rem] font-semibold transition-colors ${
                  selected ? 'text-white' : 'text-white/60 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                {selected && (
                  <motion.div
                    layoutId="ios26-desktop-pill"
                    transition={NAV_SPRING}
                    className="absolute inset-0 rounded-2xl bg-white/14 border border-white/15"
                  />
                )}
                <Icon className={`relative z-10 h-4.5 w-4.5 ${selected ? 'text-[#0a84ff]' : ''}`} />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto rounded-2xl bg-white/[0.04] p-3.5 border border-white/[0.08]">
          <div className="text-[0.72rem] font-semibold text-white/80">Architecture Souveraine</div>
          <p className="mt-1 text-[0.7rem] leading-relaxed text-white/48">
            Clés conservées uniquement sur cet appareil. Compatible navigateur, VLC, Outplayer et Infuse.
          </p>
        </div>
      </aside>

      {/* Mobile iOS 26 Floating Liquid Glass Tab Bar + Detached Search Orb */}
      {!hideMobileBar && (
        <div className="md:hidden pointer-events-none fixed inset-x-0 bottom-0 z-40">
          <div className="ios26-scroll-edge-bottom h-24 w-full absolute inset-x-0 bottom-0 pointer-events-none" />

          <div className="relative mx-auto flex max-w-md items-center gap-2.5 px-4 pb-3 safe-bottom">
            <nav
              aria-label="Navigation principale"
              className="pointer-events-auto ios26-glass-regular flex flex-1 items-center rounded-full p-1.5"
            >
              {MAIN_TABS.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    className="fluid-press relative flex flex-1 flex-col items-center justify-center rounded-full py-1.5 text-center"
                  >
                    {selected && (
                      <motion.div
                        layoutId="ios26-tab-pill"
                        transition={NAV_SPRING}
                        className="absolute inset-0 rounded-full bg-white/16 border border-white/20"
                      />
                    )}
                    <Icon
                      className={`relative z-10 h-5 w-5 transition-colors ${
                        selected ? 'text-white' : 'text-white/58'
                      }`}
                    />
                    <span
                      className={`relative z-10 mt-0.5 text-[0.68rem] font-semibold tracking-[-0.01em] transition-colors ${
                        selected ? 'text-white' : 'text-white/58'
                      }`}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Orbe Recherche détaché (signature iOS 26) */}
            <button
              type="button"
              onClick={() => onSelectTab('search')}
              aria-label="Recherche"
              className={`pointer-events-auto fluid-press ios26-glass-regular flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-full transition-colors ${
                activeTab === 'search' ? 'ring-2 ring-[#0a84ff]/80 bg-[#0a84ff]/28' : ''
              }`}
            >
              <Search
                className={`h-5 w-5 ${activeTab === 'search' ? 'text-[#64d2ff]' : 'text-white'}`}
              />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
