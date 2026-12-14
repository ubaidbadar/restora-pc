import { type ReactNode } from 'react';

interface SectionCardProps {
  title: string;
  /** One sentence on what this section controls. */
  description?: string;
  /** A button at the end of the header, e.g. "Add branch". */
  action?: ReactNode;
  /** Keep a short title and its action on the same row. */
  compactHeader?: boolean;
  /** The page header already names this section on phones; keep the card title for desktop. */
  hideTitleOnMobile?: boolean;
  /** Keep the description in the page header on narrow screens. */
  hideDescriptionOnMobile?: boolean;
  /** This card has a narrow-screen action in its header; hide the otherwise empty header at tablet widths. */
  mobileHeaderAction?: boolean;
  /** The action bar under the content (Save, Change password…). It stays in view while a long section scrolls. */
  footer?: ReactNode;
  /** Edge-to-edge content, for lists whose rows carry their own padding. */
  flush?: boolean;
  /** Lets the card grow to the page width instead of the usual max-w-3xl, for content that needs the room (e.g. a wide table). */
  wide?: boolean;
  children: ReactNode;
  className?: string;
}

/** The one layout every Settings tab uses: header, content, footer bar. Rows inside a flush card use `px-5 sm:px-6`. */
export default function SectionCard({ title, description, action, compactHeader = false, hideTitleOnMobile = false, hideDescriptionOnMobile = false, mobileHeaderAction = false, footer, flush = false, wide = false, children, className = '' }: SectionCardProps) {
  return (
    <section className={`${mobileHeaderAction ? '@container/card' : ''} rounded-card bg-surface shadow-card ${wide ? 'max-w-full' : 'max-w-3xl'} ${className}`}>
      <header className={`${hideTitleOnMobile && hideDescriptionOnMobile && !action ? 'hidden lg:flex' : 'flex'} justify-between gap-y-3 border-b border-border px-5 sm:px-6 ${compactHeader ? 'items-center gap-x-3 py-3' : 'flex-wrap items-start gap-x-4 py-4'} ${mobileHeaderAction ? '@min-[43rem]/card:max-lg:hidden' : ''}`}>
        <div className={`min-w-0 flex-1 ${compactHeader ? '' : 'basis-60'} ${hideTitleOnMobile && hideDescriptionOnMobile ? 'hidden lg:block' : ''}`}>
          <h2 className={`text-heading text-ink ${hideTitleOnMobile ? 'hidden lg:block' : ''}`}>{title}</h2>
          {description && <p className={`${hideDescriptionOnMobile ? 'hidden text-sm text-muted lg:mt-0.5 lg:block' : hideTitleOnMobile ? 'text-sm text-muted lg:mt-0.5' : 'mt-0.5 text-sm text-muted'}`}>{description}</p>}
        </div>
        {action}
      </header>
      <div className={flush ? '' : 'px-5 py-5 sm:px-6'}>{children}</div>
      {footer && (
        <footer className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-end gap-3 rounded-b-card border-t border-border bg-surface px-5 py-3 sm:px-6 lg:bottom-0">
          {footer}
        </footer>
      )}
    </section>
  );
}
