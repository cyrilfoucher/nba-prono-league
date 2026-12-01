import { Button, type ButtonProps } from "./Button";
import { CheckIcon } from "./icons";
import styles from "./ChoiceButton.module.css";
import { classNames } from "./class-names";

// Omit appliqué à chaque forme de ButtonProps (lien ou bouton) séparément.
type WithoutVariant<T> = T extends unknown ? Omit<T, "variant"> : never;

export type ChoiceButtonProps = WithoutVariant<ButtonProps> & {
  selected?: boolean;
};

export function ChoiceButton({
  selected = false,
  className,
  children,
  ...props
}: ChoiceButtonProps) {
  const choiceClassName = classNames(styles.choice, selected && styles.selected, className);
  // La coche et le gras signalent le choix sans dépendre de la couleur.
  const content = (
    <>
      {selected && <CheckIcon className={styles.check} />}
      {children}
    </>
  );

  // aria-pressed n'a de sens que sur un bouton : un lien ne s'enfonce pas.
  if (props.href !== undefined) {
    return (
      <Button {...props} variant="secondary" className={choiceClassName}>
        {content}
      </Button>
    );
  }
  return (
    <Button {...props} variant="secondary" aria-pressed={selected} className={choiceClassName}>
      {content}
    </Button>
  );
}
