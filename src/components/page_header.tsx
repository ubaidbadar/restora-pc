import { type ReactNode } from 'react';
import BackButton from './back_button';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Allow a page description to wrap onto multiple lines. */
  wrapSubtitle?: boolean;
  /** Actions shown at the end of the row. */
  children?: ReactNode;
  backTo?: string;
  backLabel?: string;
}

export default function PageHeader({ title, subtitle, wrapSubtitle = false, children, backTo, backLabel }: PageHeaderProps) {
  return (
    <header className="mb-5 flex justify-between gap-x-3 gap-y-3 lg:mb-6">
      <div className="flex min-w-0 items-start gap-1">
        <div className="grid min-w-0">
          <div className="flex min-w-0 items-center gap-1">
            {backTo && <BackButton className="-my-[0.8125rem] shrink-0" iconOnly to={backTo} label={backLabel} />}
            <h1 className="h2 min-w-0 text-ink sm:truncate">{title}</h1>
          </div>
          {subtitle && <p className={wrapSubtitle ? 'mt-0.5 text-sm text-muted' : 'mt-0.5 truncate text-sm text-muted'}>{subtitle}</p>}
        </div>
      </div>
      {children && <div className="flex items-center mb-auto gap-2">{children}</div>}
    </header>
  );
}
