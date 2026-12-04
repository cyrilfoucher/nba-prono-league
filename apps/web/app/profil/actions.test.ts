import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WRONG_CURRENT_PASSWORD_MESSAGE, WRONG_PASSWORD_MESSAGE } from "../accounts/error-messages";
import { DEMO_RESTRICTION_MESSAGES } from "../demo/accounts";
import { changePassword, deleteAccount } from "./actions";

// Champs de session.user lus par getCurrentUser.
interface SessionUser {
  id: string;
  name: string;
  username: string | null;
  displayUsername: string | null;
}

interface AuthCall {
  body: Record<string, unknown>;
  headers: Headers;
}

const mocks = vi.hoisted(() => ({
  requestHeaders: new Headers({ cookie: "session=abc" }),
  changePassword: vi.fn<(call: AuthCall) => Promise<unknown>>(),
  deleteUser: vi.fn<(call: AuthCall) => Promise<unknown>>(),
  // Session lue par getCurrentUser : aucune par défaut, donc jamais le compte de démo.
  getSession: vi.fn<() => Promise<{ user: SessionUser } | null>>(() => Promise.resolve(null)),
  ensureDeviceCookie: vi.fn<() => Promise<void>>(),
  // redirect() de Next lève une exception : on fait de même pour pouvoir la vérifier.
  redirect: vi.fn((url: string): never => {
    throw new Error(`redirect:${url}`);
  }),
}));

// Évite de charger Better Auth et Prisma : seules les deux méthodes utilisées sont simulées.
vi.mock("../accounts/auth", () => ({
  auth: {
    api: {
      changePassword: mocks.changePassword,
      deleteUser: mocks.deleteUser,
      getSession: mocks.getSession,
    },
  },
}));

vi.mock("../accounts/device-cookie", () => ({ ensureDeviceCookie: mocks.ensureDeviceCookie }));

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(mocks.requestHeaders) }));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const SIGN_IN_AGAIN_URL = "/connexion?suivant=%2Fprofil";
const PASSWORD_CHANGED_URL = "/profil?mot-de-passe=modifie";

function formDataOf(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    formData.set(name, value);
  }
  return formData;
}

const validValues = {
  currentPassword: "ancien-motdepasse",
  newPassword: "nouveau-motdepasse-solide",
  confirmation: "nouveau-motdepasse-solide",
};

beforeEach(() => {
  mocks.getSession.mockReset().mockResolvedValue(null);
  mocks.changePassword.mockReset();
  mocks.deleteUser.mockReset();
  mocks.ensureDeviceCookie.mockReset();
  mocks.ensureDeviceCookie.mockResolvedValue();
  mocks.redirect.mockClear();
});

describe("changePassword", () => {
  it("renvoie les erreurs de saisie sans appeler Better Auth", async () => {
    const state = await changePassword(
      { fieldErrors: {} },
      formDataOf({ ...validValues, confirmation: "autre" }),
    );

    expect(state).toEqual({
      fieldErrors: {
        confirmation: "La confirmation doit être identique au nouveau mot de passe",
      },
    });
    expect(mocks.changePassword).not.toHaveBeenCalled();
    expect(mocks.ensureDeviceCookie).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("renvoie une erreur pour un formulaire vide sans appeler Better Auth", async () => {
    const state = await changePassword({ fieldErrors: {} }, new FormData());

    expect(state.fieldErrors).toEqual({
      currentPassword: "La saisie du mot de passe actuel est requise",
      newPassword: "Un minimum de 12 caractères est requis",
    });
    expect(mocks.changePassword).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("appelle Better Auth avec les mots de passe et la déconnexion des autres appareils", async () => {
    mocks.changePassword.mockResolvedValue({});

    await expect(changePassword({ fieldErrors: {} }, formDataOf(validValues))).rejects.toThrow(
      `redirect:${PASSWORD_CHANGED_URL}`,
    );

    expect(mocks.changePassword).toHaveBeenCalledExactlyOnceWith({
      body: {
        currentPassword: "ancien-motdepasse",
        newPassword: "nouveau-motdepasse-solide",
        revokeOtherSessions: true,
      },
      headers: mocks.requestHeaders,
    });
  });

  it("pose le cookie d'appareil avant d'appeler Better Auth", async () => {
    const calls: string[] = [];
    mocks.ensureDeviceCookie.mockImplementation(() => {
      calls.push("ensureDeviceCookie");
      return Promise.resolve();
    });
    mocks.changePassword.mockImplementation(() => {
      calls.push("changePassword");
      return Promise.resolve({});
    });

    await expect(changePassword({ fieldErrors: {} }, formDataOf(validValues))).rejects.toThrow(
      `redirect:${PASSWORD_CHANGED_URL}`,
    );

    expect(calls).toEqual(["ensureDeviceCookie", "changePassword"]);
  });

  it("renvoie vers le profil avec l'indication de succès, sans aucun mot de passe", async () => {
    mocks.changePassword.mockResolvedValue({});

    await expect(changePassword({ fieldErrors: {} }, formDataOf(validValues))).rejects.toThrow(
      `redirect:${PASSWORD_CHANGED_URL}`,
    );
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(PASSWORD_CHANGED_URL);
    const serialized = JSON.stringify(mocks.redirect.mock.calls);
    expect(serialized).not.toContain(validValues.currentPassword);
    expect(serialized).not.toContain(validValues.newPassword);
  });

  it("renvoie une erreur de formulaire pour un mauvais mot de passe actuel", async () => {
    mocks.changePassword.mockRejectedValue(
      new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Invalid password" }),
    );

    const state = await changePassword({ fieldErrors: {} }, formDataOf(validValues));

    expect(state).toEqual({ fieldErrors: {}, formError: WRONG_CURRENT_PASSWORD_MESSAGE });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("renvoie vers la connexion, avec retour au profil, quand la session a expiré", async () => {
    mocks.changePassword.mockRejectedValue(new APIError("UNAUTHORIZED"));

    await expect(changePassword({ fieldErrors: {} }, formDataOf(validValues))).rejects.toThrow(
      `redirect:${SIGN_IN_AGAIN_URL}`,
    );
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(SIGN_IN_AGAIN_URL);
  });

  it("relance une erreur qui ne vient pas de Better Auth", async () => {
    const error = new Error("Base de données indisponible");
    mocks.changePassword.mockRejectedValue(error);

    await expect(changePassword({ fieldErrors: {} }, formDataOf(validValues))).rejects.toBe(error);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("deleteAccount", () => {
  it("transmet le mot de passe tel quel à Better Auth", async () => {
    mocks.deleteUser.mockResolvedValue({});

    await expect(deleteAccount({}, formDataOf({ password: " mot de passe " }))).rejects.toThrow(
      "redirect:/",
    );
    expect(mocks.deleteUser).toHaveBeenCalledExactlyOnceWith({
      body: { password: " mot de passe " },
      headers: mocks.requestHeaders,
    });
  });

  it("transmet un mot de passe vide quand le champ est absent", async () => {
    mocks.deleteUser.mockResolvedValue({});

    await expect(deleteAccount({}, new FormData())).rejects.toThrow("redirect:/");
    expect(mocks.deleteUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { password: "" } }),
    );
  });

  it("renvoie vers l'accueil après la suppression", async () => {
    mocks.deleteUser.mockResolvedValue({});

    await expect(deleteAccount({}, formDataOf({ password: "motdepasse" }))).rejects.toThrow(
      "redirect:/",
    );
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/");
  });

  it("renvoie une erreur de formulaire sans redirection pour un mauvais mot de passe", async () => {
    mocks.deleteUser.mockRejectedValue(
      new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Invalid password" }),
    );

    const state = await deleteAccount({}, formDataOf({ password: "motdepasse" }));

    expect(state).toEqual({ formError: WRONG_PASSWORD_MESSAGE });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("renvoie vers la connexion, avec retour au profil, quand la session a expiré", async () => {
    mocks.deleteUser.mockRejectedValue(new APIError("UNAUTHORIZED"));

    await expect(deleteAccount({}, formDataOf({ password: "motdepasse" }))).rejects.toThrow(
      `redirect:${SIGN_IN_AGAIN_URL}`,
    );
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(SIGN_IN_AGAIN_URL);
  });

  it("relance une erreur qui ne vient pas de Better Auth, sans redirection", async () => {
    const error = new Error("Base de données indisponible");
    mocks.deleteUser.mockRejectedValue(error);

    await expect(deleteAccount({}, formDataOf({ password: "motdepasse" }))).rejects.toBe(error);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("refus au compte de démo", () => {
  const demoSession = {
    user: { id: "demo-user-id", name: "Demo", username: "demo", displayUsername: "Demo" },
  };
  const playerSession = {
    user: { id: "user-1", name: "Joueur_1", username: "joueur_1", displayUsername: "Joueur_1" },
  };

  it("refuse changePassword au compte de démo sans appeler Better Auth", async () => {
    mocks.getSession.mockResolvedValue(demoSession);

    const state = await changePassword({ fieldErrors: {} }, formDataOf(validValues));

    expect(state).toEqual({
      fieldErrors: {},
      formError: DEMO_RESTRICTION_MESSAGES.changePassword,
    });
    expect(mocks.changePassword).not.toHaveBeenCalled();
    expect(mocks.ensureDeviceCookie).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("refuse changePassword au compte de démo avant même de valider la saisie", async () => {
    mocks.getSession.mockResolvedValue(demoSession);

    const state = await changePassword({ fieldErrors: {} }, new FormData());

    expect(state).toEqual({
      fieldErrors: {},
      formError: DEMO_RESTRICTION_MESSAGES.changePassword,
    });
  });

  it("refuse deleteAccount au compte de démo sans appeler Better Auth", async () => {
    mocks.getSession.mockResolvedValue(demoSession);

    const state = await deleteAccount({}, formDataOf({ password: "motdepasse" }));

    expect(state).toEqual({ formError: DEMO_RESTRICTION_MESSAGES.deleteAccount });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.ensureDeviceCookie).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("ne reconnaît pas la démo par le nom affiché", async () => {
    // Le pseudo en base fait foi : un nom affiché « Demo » ne suffit pas.
    mocks.getSession.mockResolvedValue({
      user: { id: "user-2", name: "Demo", username: "demo_fan", displayUsername: "Demo" },
    });
    mocks.deleteUser.mockResolvedValue({});

    await expect(deleteAccount({}, formDataOf({ password: "motdepasse" }))).rejects.toThrow(
      "redirect:/",
    );
    expect(mocks.deleteUser).toHaveBeenCalledOnce();
  });

  it("laisse un compte ordinaire changer son mot de passe", async () => {
    mocks.getSession.mockResolvedValue(playerSession);
    mocks.changePassword.mockResolvedValue({});

    await expect(changePassword({ fieldErrors: {} }, formDataOf(validValues))).rejects.toThrow(
      `redirect:${PASSWORD_CHANGED_URL}`,
    );
    expect(mocks.changePassword).toHaveBeenCalledOnce();
  });

  it("laisse un compte ordinaire supprimer son compte", async () => {
    mocks.getSession.mockResolvedValue(playerSession);
    mocks.deleteUser.mockResolvedValue({});

    await expect(deleteAccount({}, formDataOf({ password: "motdepasse" }))).rejects.toThrow(
      "redirect:/",
    );
    expect(mocks.deleteUser).toHaveBeenCalledOnce();
  });
});
