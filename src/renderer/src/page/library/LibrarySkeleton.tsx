/** 仅在首屏没有缓存时占位。复用实际横幅高度、卡片比例和响应式列数。 */
export function HeroSkeleton() {
  return (
    <div className="library-hero library-hero-skeleton" aria-busy="true">
      <div aria-hidden="true">
        <span className="library-shimmer h-3 w-1/4" />
        <span className="library-shimmer h-10 w-3/4" />
        <span className="library-shimmer h-4 w-full" />
        <span className="library-shimmer mt-4 h-10 w-44" />
      </div>
    </div>
  )
}

export function LibrarySkeleton() {
  return (
    <div className="size-full overflow-hidden" aria-busy="true">
      <HeroSkeleton />
      {[true, false].map((wide) => (
        <div
          key={String(wide)}
          className="library-section library-shelf-skeleton"
          aria-hidden="true"
        >
          <div className="library-shimmer h-5 w-24" />
          <div className="library-grid" data-wide={wide}>
            <div className="library-grid-row">
              {Array.from({ length: wide ? 5 : 7 }, (_, index) => (
                <div key={index} className="min-w-0 overflow-hidden">
                  <span
                    className={
                      wide
                        ? 'library-art library-playback-art library-shimmer'
                        : 'library-art library-shimmer'
                    }
                  />
                  <span className="library-shimmer mt-3 h-3.5 w-3/4" />
                  <span className="library-shimmer mt-2 h-3 w-1/2" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
