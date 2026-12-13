import { type ReactNode } from 'react';
import BackButton from './back_button';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Actions shown at the end of the row. */
  children?: ReactNode;
  backTo?: string;
  backLabel?: string;
}

export default function PageHeader({ title, subtitle, children, backTo, backLabel }: PageHeaderProps) {
  return (
    <header className="mb-5 flex justify-between gap-x-3 gap-y-3 lg:mb-6">
      <div className="flex min-w-0 items-center gap-1">
        {backTo && <BackButton className="-my-[0.8125rem]" iconOnly to={backTo} label={backLabel} />}
        <div className="grid min-w-0">
          <h1 className="h2 text-ink sm:truncate">{title}</h1>
          {subtitle && <p className="mt-0.5 truncate text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {children && <div className="flex items-center mb-auto gap-2">{children}</div>}
    </header>
  );
}
