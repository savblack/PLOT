// "Rate Plot on the App Store": Home's top card on the iPhone
// (@plot/core/ratePlot.js has the rule for when it may show). Not the same as
// ratePrompt.js, which asks how a title was.
//
// The card asks for a rating outright. It never asks whether the person is
// enjoying Plot first: that is a filter to keep unhappy people away from the
// store, and Apple's guidance is against it.
import { RATE_PROMPT } from './ratePrompt.js';

export const RATE_PLOT = {
  title: 'Rate Plot on the App Store',
  body: 'A rating or a few words helps other people find Plot.',
  cta: 'Rate Plot',
  notNow: RATE_PROMPT.dismiss,
};
