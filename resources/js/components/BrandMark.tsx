import { cx } from './ui';

const sizes = {
  sm: { frame: 'h-9 w-9 rounded-xl', image: 'w-[45px]' },
  md: { frame: 'h-10 w-10 rounded-xl', image: 'w-[50px]' },
  lg: { frame: 'h-11 w-11 rounded-2xl', image: 'w-[55px]' },
};

export function BrandMark({ size = 'sm' }: { size?: keyof typeof sizes }) {
  return (
    <span className={cx('relative block shrink-0 overflow-hidden bg-white shadow-sm', sizes[size].frame)} aria-label="Logo Pulung Sejagat">
      <img src="/images/logo.jpeg" alt="" className={cx('absolute left-1/2 top-0 max-w-none -translate-x-1/2', sizes[size].image)} />
    </span>
  );
}
