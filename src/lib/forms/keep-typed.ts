import { startTransition, type FormEvent } from "react";

/**
 * Submits a form without emptying it.
 *
 * React clears every uncontrolled field once a form's action finishes, and
 * it does not ask whether the action worked: a store that mistyped its
 * website address lost its whole page to the error message. A submit that
 * is prevented here and dispatched by hand is never followed by that clear,
 * and `useFormStatus` still reports it, because the dispatch happens inside
 * the submit event's own transition.
 *
 * Goes beside `action`, not instead of it: `<form action={run}
 * onSubmit={keepTyped(run)}>`. The form decides for itself when to
 * `reset()`, which is when the thing it was for has actually happened.
 */
export function keepTyped(run: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => run(formData));
  };
}
