import { useRef, useState } from "react";
import { StyleSheet, Text, View, type TextInputInstance } from "react-native";

import { Button } from "../components/Button";
import { FormError } from "../components/FormError";
import { TextField } from "../components/TextField";
import { fontSize, space, useColors } from "../theme";
import type { SessionResult } from "./session";
import { useSession } from "./SessionProvider";
import { getSignInErrorMessage } from "./sign-in-error";

type PendingAction = "signIn" | "demo" | null;

// En cas de succès, rien à faire ici : le layout racine affiche les onglets dès que la session change.
export function SignInForm() {
  const colors = useColors();
  const { signIn, signInDemo } = useSession();
  const passwordRef = useRef<TextInputInstance>(null);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [error, setError] = useState<string | null>(null);
  const isPending = pendingAction !== null;

  async function run(action: Exclude<PendingAction, null>, request: () => Promise<SessionResult>) {
    // Un second appui pendant l'appel enverrait une seconde tentative au limiteur du serveur.
    if (isPending) {
      return;
    }
    setPendingAction(action);
    setError(null);
    try {
      const result = await request();
      if (!result.ok) {
        setError(result.error);
        setPendingAction(null);
      }
    } catch (caught) {
      setError(getSignInErrorMessage(caught));
      setPendingAction(null);
    }
  }

  function handleSignIn() {
    void run("signIn", () => signIn(identifier, password));
  }

  function handleDemo() {
    void run("demo", signInDemo);
  }

  return (
    <View style={styles.form}>
      <FormError message={error} />
      <TextField
        label="Pseudo ou e-mail"
        value={identifier}
        onChangeText={setIdentifier}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        keyboardType="email-address"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        editable={!isPending}
      />
      <TextField
        ref={passwordRef}
        label="Mot de passe"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={handleSignIn}
        editable={!isPending}
      />
      <Button
        label="Se connecter"
        pendingLabel="Connexion…"
        isPending={pendingAction === "signIn"}
        disabled={isPending}
        onPress={handleSignIn}
      />
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        Ou découvrir l'appli sans compte :
      </Text>
      <Button
        label="Essayer la démo"
        pendingLabel="Ouverture de la démo…"
        variant="secondary"
        isPending={pendingAction === "demo"}
        disabled={isPending}
        onPress={handleDemo}
      />
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        La création de compte se fait sur le site.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: space[4],
  },
  hint: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
});
