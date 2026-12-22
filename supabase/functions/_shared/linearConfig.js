// Where in-app feedback and abuse reports are filed in Linear. Every id the
// feedback functions use is here and nowhere else.
//
// These are ids from the workspace, read from Linear's API on 22 Dec 2026.
// They are not secrets. If a label or state is deleted or recreated in
// Linear, its id changes: look the new one up (team > labels / states in
// Linear's API, or the Linear connector) and change it here.

/** Team "Susumu House", key SUH. */
export const LINEAR_TEAM_ID = '02258db0-9023-4f6a-86d0-562e67bdf596';
/** Project "Plot". */
export const LINEAR_PROJECT_ID = '9cec4964-8907-440a-93c3-d0169ae5b8e8';

/**
 * The team's Triage state: new feedback waits there until the owner has read
 * it. Triage is switched on for the team. If it is ever switched off, Linear
 * refuses this id and linearIntake.js files the issue again without a state,
 * which puts it in the team's default (Backlog).
 */
export const LINEAR_TRIAGE_STATE_ID = '00b68317-63a2-4649-9d26-d5481dab82a6';

/** Source > "User feedback": on every issue filed from the app. */
export const LINEAR_SOURCE_LABEL_ID = '3f27ee2e-1248-4bbc-a601-6e62e966d357';

/** The feedback form's three kinds, as workspace labels. */
export const LINEAR_KIND_LABEL_IDS = Object.freeze({
  bug: '7d0decaa-5150-4887-824f-3b186285ea60', // Bug
  feature: '72bf454a-e9b3-4d0f-b783-a1830787841f', // Feature
  general: 'ddcd6e8b-2ec5-48c6-b9de-280e7f88508f', // Improvement
});

// The "Review" label is deliberately absent. It means the owner must act, and
// is hers to add.

/** Labels for one piece of feedback: its kind, and where it came from. */
export function feedbackLabelIds(type) {
  return [LINEAR_KIND_LABEL_IDS[type] ?? LINEAR_KIND_LABEL_IDS.general, LINEAR_SOURCE_LABEL_ID];
}

/** An abuse report is not a bug, a feature or an improvement: the source label only. */
export function reportLabelIds() {
  return [LINEAR_SOURCE_LABEL_ID];
}
