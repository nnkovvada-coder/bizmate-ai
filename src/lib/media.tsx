import { useState } from 'react';
import { ImageOff } from 'lucide-react';

export const MEDIA = {
  heroCafeOwner: '/src/assets/images/hero_cafe_owner_1797528877123.jpg',
  handloomStudio: '/src/assets/images/studio_handloom_textiles_1797528878471.jpg',
  skincareFlatlay: '/src/assets/images/skincare_product_flatlay_1797528878376.jpg',
  bakeryDesk: '/src/assets/images/bakery_packaging_desk_1797528878817.jpg',
} as const;

interface EditorialImageProps {
  src: string;
  alt: string;
  caption?: string;
  className?: string;
  containerClassName?: string;
  priority?: boolean;
}

export function EditorialImage({
  src,
  alt,
  caption,
  className = '',
  containerClassName = '',
  priority = false,
}: EditorialImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F4F1FA] border border-[#E6E1F0] text-[#6C657C] p-6 text-center ${containerClassName}`}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="w-6 h-6 mb-2 opacity-60" strokeWidth={1.6} />
        <span className="text-xs font-medium">{caption || 'BIZMATE AI Studio'}</span>
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-[#F4F1FA] ${containerClassName}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    </div>
  );
}
