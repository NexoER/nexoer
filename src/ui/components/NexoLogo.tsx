export interface NexoLogoProps {
  readonly className?: string;
}

/**
 * Marca vetorial oficial "Nexo Negativo": duas entidades simétricas (C2) que formam
 * o monograma N e esculpem o losango horizontal de Heuser em espaço negativo real.
 */
export function NexoLogo({ className }: NexoLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 8H20L30 18V25L22 32L30 39V44L20 34V52A4 4 0 0 1 16 56H12A4 4 0 0 1 8 52V12A4 4 0 0 1 12 8Z"
        fill="var(--color-entity)"
      />
      <path
        d="M52 56H44L34 46V39L42 32L34 25V20L44 30V12A4 4 0 0 1 48 8H52A4 4 0 0 1 56 12V52A4 4 0 0 1 52 56Z"
        fill="var(--color-relationship)"
      />
    </svg>
  );
}
