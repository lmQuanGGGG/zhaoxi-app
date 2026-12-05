/**
 * Admin screens that are switched off for now. The code stays in place: flip a switch back to
 * `true` to show the screen in the menu and let `?view=` open it again.
 *
 * - command:  Operations Command Center (backlog / SLA forecast / agent workload)
 * - routing:  AI routing of support and service work to agents
 * - workflow: playbook suggestions and step-by-step approval workflows
 * They repeat what the support chat desk already shows and are not used at the current scale.
 */
export const adminFeatures = {
  command: false,
  routing: false,
  workflow: false,
} as const;

export type SwitchableTab = keyof typeof adminFeatures;

/** True unless the tab is one of the switches above and that switch is off. */
export function adminTabEnabled(tab: string): boolean {
  return !(tab in adminFeatures) || adminFeatures[tab as SwitchableTab];
}
