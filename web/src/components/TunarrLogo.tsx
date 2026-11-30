import type { CSSProperties } from 'react';

type Props = {
  style?: CSSProperties;
  className?: string;
};

export default function TunarrLogo({ style, className }: Props) {
  return (
    <img
      src={`${import.meta.env.BASE_URL.replace(/\/$/, '')}/logo-plane.png`}
      alt="ChannelFlow"
      className={className}
      style={{ maxWidth: '100%', height: 'auto', ...style }}
    />
  );
}
