import type { ReactNode, MouseEvent } from "react";
import { createPortal } from "react-dom";
import styles from "./ModalOverlay.module.css";

type Props = {
  children: ReactNode;
  /** Optional click on the dimmed area (not the dialog frame). */
  onBackdropClick?: () => void;
  /** Extra class on the backdrop (tint / blur). */
  backdropClassName?: string;
  /** Extra class on the scrollable frame around children. */
  frameClassName?: string;
};

/**
 * Viewport-fixed modal layer. Escapes app shells that scroll or use
 * transform, so confirm dialogs stay centered in the visible window.
 */
export function ModalOverlay({
  children,
  onBackdropClick,
  backdropClassName,
  frameClassName,
}: Props) {
  if (typeof document === "undefined") return null;

  function onBackdrop(e: MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    onBackdropClick?.();
  }

  return createPortal(
    <div
      className={
        backdropClassName
          ? `${styles.backdrop} ${backdropClassName}`
          : styles.backdrop
      }
      role="presentation"
      onClick={onBackdrop}
    >
      <div
        className={
          frameClassName ? `${styles.frame} ${frameClassName}` : styles.frame
        }
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
