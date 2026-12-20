/**
 * Whether the iPhone app shows Stage B. This is the iPhone's own switch,
 * STAGE_B_IPHONE_ENABLED in @plot/core/features.js, so the iPhone app can run
 * Stage B while the web app keeps STAGE_B_ENABLED off. Every Stage B check in
 * this app reads this name, not the core one.
 */
import { STAGE_B_IPHONE_ENABLED } from '@plot/core/features.js';

export const STAGE_B_ENABLED: boolean = STAGE_B_IPHONE_ENABLED;
