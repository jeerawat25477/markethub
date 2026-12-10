/** Help centre topics; text lives in messages under Help.topics.<topic>. */
export const HELP_TOPICS = ["how-to-order", "shipping", "returns", "contact"] as const;
export type HelpTopic = (typeof HELP_TOPICS)[number];
export const isHelpTopic = (value: string): value is HelpTopic => (HELP_TOPICS as readonly string[]).includes(value);
