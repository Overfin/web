// An image shows once it's there: until then its frame shimmers, while it
// is in view. On the image, `use:loaded` marks it loaded when it has (or
// failed, so the frame stops shimmering either way). One
// the browser had already (there within a tenth of a second) shows at once,
// without its fade: going from page to page, pictures already seen don't
// blink.
//
// Out of view (further along a row, below the page), a lazy image doesn't
// load until it's near: its frame doesn't shimmer meanwhile, or the page
// would be drawn again and again for nothing anybody sees.

let watcher: IntersectionObserver | undefined;

function inView(): IntersectionObserver {
  watcher ??= new IntersectionObserver((entries) => {
    for (const e of entries) e.target.classList.toggle('loading', e.isIntersecting);
  });
  return watcher;
}

export function loaded(img: HTMLImageElement) {
  const start = performance.now();
  const frame = img.parentElement;
  const done = () => {
    // Without the fade only for this once: its other transitions (a zoom
    // on hover) come back once it's shown.
    if (performance.now() - start < 100) {
      img.style.transition = 'none';
      requestAnimationFrame(() => requestAnimationFrame(() => (img.style.transition = '')));
    }
    img.classList.add('loaded');
    if (frame) {
      inView().unobserve(frame);
      frame.classList.remove('loading');
    }
  };
  if (img.complete) done();
  else if (frame) inView().observe(frame);
  img.addEventListener('load', done);
  img.addEventListener('error', done);
  return {
    destroy() {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      if (frame) inView().unobserve(frame);
    },
  };
}
