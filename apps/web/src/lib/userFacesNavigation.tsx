import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";

export type OpenUserFacesProfile = (nick: string) => void;

const OpenUserFacesProfileContext = createContext<OpenUserFacesProfile | null>(
  null,
);

/** Provides the OS-level (or in-app) opener for a UserFaces public profile. */
export function UserFacesProfileOpener({
  openProfile,
  children,
}: {
  openProfile: OpenUserFacesProfile;
  children: ReactNode;
}) {
  const stable = useCallback(
    (nick: string) => {
      const trimmed = nick.trim();
      if (!trimmed) return;
      openProfile(trimmed);
    },
    [openProfile],
  );
  const value = useMemo(() => stable, [stable]);
  return (
    <OpenUserFacesProfileContext.Provider value={value}>
      {children}
    </OpenUserFacesProfileContext.Provider>
  );
}

export function useOpenUserFacesProfile(): OpenUserFacesProfile {
  const open = useContext(OpenUserFacesProfileContext);
  return open ?? (() => undefined);
}
