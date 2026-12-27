// What the editors (TB-3, SP-404, JV-2080, S-1) share in their windows: the fit zoom, value dragging, dialogs and a
// few small hooks. Each editor keeps its own controls, drawings and styles; the dialogs' and menus' CSS classes
// (.dialog-back, .dialog, .menu) are styled by the app that uses them.
export { getZoom, setZoom } from "./zoom";
export { useFitZoom } from "./useFitZoom";
export { useValueDrag, type ValueDragOptions } from "./useValueDrag";
export { useSize } from "./useSize";
export { useDismiss } from "./useDismiss";
export { useLatest, type Latest } from "./useLatest";
export { useUndoKeys } from "./useUndoKeys";
export { Knob as BaseKnob, knobAngle, type KnobProps as BaseKnobProps } from "./Knob";
export * from "./platform";
export * from "./dialogs";
export * from "./Dialog";
export { createEditQueue, type EditQueue, type Schedule } from "./editQueue";
export * from "./libraryPaths";
export * from "./libraryTree";
export { useLibraryFolder, type LibraryFiles, type LibraryFolder } from "./useLibraryFolder";
export { LibraryBrowser, fileKey, type LibraryBrowserProps, type LibraryKind } from "./LibraryBrowser";
export * as undoHistory from "./undoHistory";
