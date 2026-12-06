/** Opaque identifier (nanoid) for any document entity. */
export type Id = string;

/** A 2D point or vector in canvas pixel coordinates unless stated otherwise. */
export type Vec2 = [number, number];

/**
 * A deformer bound to one parameter. `rotate` maps parameter value to degrees about the part
 * pivot; `warp` maps it to per-lattice-point offsets over the part's bounding box.
 */
export type Deformer =
  | { kind: "rotate"; paramId: Id; keys: [value: number, degrees: number][] }
  | {
      kind: "warp";
      paramId: Id;
      grid: [cols: number, rows: number];
      /** Each `offsets` array has exactly `cols * rows` entries. */
      keys: { value: number; offsets: Vec2[] }[];
    };

/** A scalar the rig exposes (head angle, eye openness, ...). */
export interface Parameter {
  id: Id;
  name: string;
  min: number;
  max: number;
  default: number;
}

/** Derived render mesh. A cache rebuilt from the outline; never stored in the document. */
export interface Mesh {
  vertices: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
}
