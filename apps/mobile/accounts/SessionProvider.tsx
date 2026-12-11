import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  hasSessionToken,
  signIn as requestSignIn,
  signInDemo as requestDemoSignIn,
  signOut as requestSignOut,
  type SessionResult,
} from "./session";
import { onSessionExpired } from "./session-expired";

// "loading" : le stockage du téléphone n'a pas encore été lu.
export type SessionStatus = "loading" | "signedIn" | "signedOut";

type SessionContextValue = {
  status: SessionStatus;
  signIn: (identifier: string, password: string) => Promise<SessionResult>;
  signInDemo: () => Promise<SessionResult>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

type SessionProviderProps = {
  children: ReactNode;
};

export function SessionProvider({ children }: SessionProviderProps) {
  const [status, setStatus] = useState<SessionStatus>("loading");

  useEffect(() => {
    let isCurrent = true;
    hasSessionToken()
      .then((hasToken) => {
        if (isCurrent) {
          setStatus(hasToken ? "signedIn" : "signedOut");
        }
      })
      // Stockage illisible : mieux vaut redemander la connexion que bloquer l'appli.
      .catch(() => {
        if (isCurrent) {
          setStatus("signedOut");
        }
      });
    return () => {
      isCurrent = false;
    };
  }, []);

  // Un 401 du serveur a effacé le jeton (apiFetch) : retour à l'écran de connexion.
  useEffect(
    () =>
      onSessionExpired(() => {
        setStatus("signedOut");
      }),
    [],
  );

  const signIn = useCallback(async (identifier: string, password: string) => {
    const result = await requestSignIn(identifier, password);
    if (result.ok) {
      setStatus("signedIn");
    }
    return result;
  }, []);

  const signInDemo = useCallback(async () => {
    const result = await requestDemoSignIn();
    if (result.ok) {
      setStatus("signedIn");
    }
    return result;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await requestSignOut();
    } finally {
      setStatus("signedOut");
    }
  }, []);

  const value = useMemo(
    () => ({ status, signIn, signInDemo, signOut }),
    [status, signIn, signInDemo, signOut],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionContextValue {
  const session = use(SessionContext);
  if (!session) {
    throw new Error("useSession doit être appelé sous un SessionProvider.");
  }
  return session;
}
