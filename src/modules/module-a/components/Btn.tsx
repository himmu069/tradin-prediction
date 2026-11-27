import React from 'react';
import { Magnetic } from '@/components/motion-primitives/magnetic';

export interface BtnProps {
  onClick: () => void | Promise<void>;
  label: string;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  'aria-label'?: string;
}

const BG: Record<string, string> = {
  primary: '#6b9e75',
  secondary: '#ffffff',
  danger: '#8aa2b2',
};

const BORDERS: Record<string, string> = {
  primary: '1px solid #6b9e75',
  secondary: '1px solid #b2c8cd',
  danger: '1px solid #8aa2b2',
};

/**
 * Accessible institutional terminal button with loading and disabled states.
 * Guarantees minimum 44px height for accessibility standards.
 *
 * @param props - Button properties
 * @returns React element
 */
export function Btn({
  onClick,
  label,
  loading = false,
  disabled = false,
  variant = 'primary',
  'aria-label': ariaLabel,
}: BtnProps): React.JSX.Element {
  const isDisabled = disabled || loading;
  const buttonElement = (
    <button
      type="button"
      aria-label={ariaLabel ?? label}
      aria-busy={loading}
      disabled={isDisabled}
      onClick={(): void => {
        void onClick();
      }}
      style={{
        minHeight: 44,
        padding: '0 18px',
        background: isDisabled ? '#f6f9f6' : BG[variant] ?? BG.primary,
        color: isDisabled ? '#b2c8cd' : variant === 'secondary' ? '#101912' : '#ffffff',
        border: isDisabled ? '1px solid #b2c8cd' : BORDERS[variant] ?? '1px solid #6b9e75',
        borderRadius: 8,
        fontWeight: 600,
        fontSize: 13,
        letterSpacing: '0.02em',
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        boxShadow: 'none',
        transition: 'all 0.15s ease-in-out',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
      }}
      onFocus={(e): void => {
        e.currentTarget.style.outline = '2px solid #6b9e75';
        e.currentTarget.style.outlineOffset = '2px';
      }}
      onBlur={(e): void => {
        e.currentTarget.style.outline = 'none';
      }}
    >
      {loading ? '⟳ Processing…' : label}
    </button>
  );

  if (variant === 'primary' && !isDisabled) {
    return <Magnetic intensity={0.15}>{buttonElement}</Magnetic>;
  }

  return buttonElement;
}
