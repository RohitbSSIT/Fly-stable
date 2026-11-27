import { FlyStableLogo } from '@/components/FlyStableLogo';

export function PortalBrand({ label, title, heading = false }: {
  label: string;
  title: string;
  heading?: boolean;
}) {
  const Title = heading ? 'h1' : 'span';

  return (
    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
      <FlyStableLogo size={52} className="size-10 shrink-0 object-contain sm:size-[52px]" />
      <div className="min-w-0">
        <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-amber-700">{label}</span>
        <Title className="block truncate font-display text-lg font-black tracking-tight text-slate-950 sm:text-2xl">{title}</Title>
      </div>
    </div>
  );
}
