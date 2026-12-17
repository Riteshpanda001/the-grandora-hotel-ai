import { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Expand } from 'lucide-react';
import type { GalleryItem } from '../../types/hotel.ts';
import { ResilientImage } from '../common/ResilientImage.tsx';
import { useFocusTrap } from '../../hooks/useFocusTrap.ts';

interface GallerySectionProps {
  items: GalleryItem[];
}

const CATEGORIES: Array<'All' | GalleryItem['category']> = [
  'All',
  'Architecture',
  'Suites',
  'Dining',
  'Wellness',
];

export function GallerySection({ items }: GallerySectionProps) {
  const [filter, setFilter] = useState<'All' | GalleryItem['category']>('All');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const lastGalleryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeLightboxBtnRef = useRef<HTMLButtonElement | null>(null);
  const lightboxRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(lightboxIndex !== null, lightboxRef);

  const visibleItems =
    filter === 'All' ? items : items.filter((item) => item.category === filter);

  const activeItem = lightboxIndex !== null ? visibleItems[lightboxIndex] ?? null : null;

  const closeLightbox = () => {
    setLightboxIndex(null);
    requestAnimationFrame(() => lastGalleryTriggerRef.current?.focus());
  };

  const stepLightbox = (delta: number) => {
    if (lightboxIndex === null || visibleItems.length === 0) return;
    setLightboxIndex((lightboxIndex + delta + visibleItems.length) % visibleItems.length);
  };

  useEffect(() => {
    if (lightboxIndex === null) return;
    closeLightboxBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
        requestAnimationFrame(() => lastGalleryTriggerRef.current?.focus());
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null || visibleItems.length === 0
            ? null
            : (prev - 1 + visibleItems.length) % visibleItems.length
        );
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null || visibleItems.length === 0 ? null : (prev + 1) % visibleItems.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, visibleItems.length]);

  return (
    <section id="gallery" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#8A6A35]">
              Gallery
            </p>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
              Inside The Grandora Hotel
            </h2>
          </div>

          {/* Interactive category filter control */}
          <div
            role="tablist"
            aria-label="Filter gallery spaces"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3F5F8] border border-[#C9D1DC] rounded-lg"
          >
            {CATEGORIES.map((category) => {
              const selected = filter === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setFilter(category);
                    setLightboxIndex(null);
                  }}
                  className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    selected
                      ? 'bg-[#1F3A5F] text-white'
                      : 'text-[#4A5260] hover:text-[#1F3A5F]'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleItems.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={(e) => {
                lastGalleryTriggerRef.current = e.currentTarget;
                setLightboxIndex(idx);
              }}
              className={`group text-left bg-white border border-[#C9D1DC] rounded-lg overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B08D57] ${
                idx === 0 && filter === 'All' ? 'sm:col-span-2 lg:col-span-2' : ''
              }`}
            >
              <div
                className={`relative overflow-hidden bg-[#F3F5F8] ${
                  idx === 0 && filter === 'All' ? 'aspect-[16/9]' : 'aspect-[4/3]'
                }`}
              >
                <ResilientImage
                  src={item.imageUrl}
                  alt={item.imageAlt}
                  fallbackTitle={item.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span
                  aria-hidden="true"
                  className="absolute bottom-3 right-3 p-2 rounded-md bg-[#1F3A5F]/80 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Expand className="w-4 h-4" />
                </span>
              </div>
              <div className="p-4 sm:p-5">
                <p className="text-xs font-medium text-[#8A6A35]">{item.category}</p>
                <h3 className="mt-1 font-serif text-lg font-semibold text-[#1F3A5F]">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-[#4A5260]">{item.caption}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Lightbox Modal */}
      {activeItem && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.title}
          className="fixed inset-0 z-50 bg-[#1B1F27]/90 flex items-center justify-center p-4"
          onClick={closeLightbox}
        >
          <div
            ref={lightboxRef}
            className="max-w-4xl w-full max-h-[92vh] overflow-y-auto bg-white rounded-lg border border-[#C9D1DC]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#C9D1DC]">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#8A6A35]">
                  {activeItem.category} · <span className="tabular-nums">{lightboxIndex + 1} / {visibleItems.length}</span>
                </p>
                <h3 className="font-serif text-lg font-semibold text-[#1F3A5F] truncate">
                  {activeItem.title}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => stepLightbox(-1)}
                  aria-label="Previous image"
                  className="p-2 rounded-md text-[#1F3A5F] hover:bg-[#F3F5F8] cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => stepLightbox(1)}
                  aria-label="Next image"
                  className="p-2 rounded-md text-[#1F3A5F] hover:bg-[#F3F5F8] cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <button
                  ref={closeLightboxBtnRef}
                  type="button"
                  onClick={closeLightbox}
                  aria-label="Close gallery preview"
                  className="p-2 rounded-md text-[#4A5260] hover:bg-[#F3F5F8] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="aspect-[16/10] bg-[#1F3A5F]">
              <ResilientImage
                src={activeItem.imageUrl}
                alt={activeItem.imageAlt}
                fallbackTitle={activeItem.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="px-5 py-3 text-sm text-[#4A5260] bg-[#F3F5F8] border-t border-[#C9D1DC]">
              {activeItem.caption}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
