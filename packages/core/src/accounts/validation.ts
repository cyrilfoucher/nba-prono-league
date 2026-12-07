import { z } from "zod";

// Lettres sans accent, chiffres, tiret et tiret bas uniquement.
const USERNAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const USERNAME_MAX_LENGTH = 20;

// Règles de l'inscription : utilisées par le formulaire (erreurs affichées tout de suite)
// et par le serveur (données refusées même si le formulaire est contourné).
export const signUpSchema = z.object({
  username: z
    .string()
    .min(3, "Un minimum de trois caractères est requis")
    .max(USERNAME_MAX_LENGTH, `Un maximum de ${USERNAME_MAX_LENGTH} caractères est autorisé`)
    .regex(
      USERNAME_PATTERN,
      "Le pseudo ne peut contenir que des lettres sans accent, des chiffres, des tirets et des tirets bas.",
    ),
  email: z.email("Adresse email invalide"),
  // Pas de .trim() : un mot de passe est gardé tel quel, espaces compris (recommandation du NIST).
  password: z
    .string()
    .min(12, "Un minimum de 12 caractères est requis")
    .max(128, "Le mot de passe ne peut dépasser 128 caractères"),
});

export type SignUpInput = z.infer<typeof signUpSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "La saisie du mot de passe actuel est requise"),
    newPassword: signUpSchema.shape.password,
    confirmation: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmation, {
    message: "La confirmation doit être identique au nouveau mot de passe",
    path: ["confirmation"],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
