import { startTransition, type FormEvent } from "react";

/**
 * Envoie un formulaire à son action sans que React le remette à zéro.
 *
 * `<form action>` vide les champs après chaque réponse, même refusée, et remet
 * listes et cases contrôlées à leur valeur de départ dans la page alors que
 * l'état React garde la dernière : l'écran annonce un choix, l'envoi suivant en
 * transporte un autre. À poser en plus de `action`, qui sert sans JavaScript.
 */
export function keepForm(action: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => action(data));
  };
}
