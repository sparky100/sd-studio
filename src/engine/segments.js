// The consolidated segment reading, shared by the engine-facing table/CSV
// code and the UI. A model's subscript elements are real identifiers; this
// is the one pseudo-key that stands for every element at once, so it cannot
// collide with one of them.
export const ALL_SEGMENTS = '__all_segments__';

// The editor's other choice: keep the long-standing per-element charts.
// Distinct from a real element, and from ALL_SEGMENTS.
export const SEPARATE_SEGMENTS = '__separate_segments__';
