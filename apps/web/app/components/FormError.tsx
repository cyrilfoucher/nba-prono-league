import styles from "./FormError.module.css";

interface FormErrorProps {
  message?: string;
}

// role="alert" fait annoncer le message par les lecteurs d'écran dès qu'il apparaît.
export function FormError({ message }: FormErrorProps) {
  if (!message) {
    return null;
  }
  return (
    <p role="alert" className={styles.error}>
      {message}
    </p>
  );
}
