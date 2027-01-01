/* Discord sign-in comes back here because TipBot's allowlist covers /models/* but not /ollie/.
 * Hands the one-time code on and leaves nothing in the history. */
location.replace("/ollie/" + location.hash);
