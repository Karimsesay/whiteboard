export type KidsActivityMode = 'step-by-step' | 'trace' | 'colouring' | 'free-draw';

export type KidsCategory =
  | 'animals'
  | 'characters'
  | 'vehicles'
  | 'nature'
  | 'food'
  | 'buildings'
  | 'letters';

export type KidsAgeLevel = 'beginner' | 'explorer' | 'artist';

export type KidsDrawingDifficulty = 'simple' | 'detailed';

export type KidsTool = 'brush' | 'crayon' | 'rainbow' | 'fill' | 'shape' | 'eraser';

export type KidsShapeType = 'circle' | 'square' | 'triangle' | 'oval' | 'star' | 'heart';

export type KidsPrimitive =
  | {
      type: 'circle';
      cx: number; // normalized 0..1
      cy: number;
      r: number;
      fill?: string;
    }
  | {
      type: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      rotation?: number; // radians
      fill?: string;
    }
  | {
      type: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      radius?: number;
      fill?: string;
    }
  | {
      type: 'polygon';
      points: Array<[number, number]>;
      closed?: boolean;
      fill?: string;
    }
  | {
      type: 'arc';
      cx: number;
      cy: number;
      r: number;
      startAngle: number;
      endAngle: number;
      counterclockwise?: boolean;
    }
  | {
      type: 'quadratic';
      x0: number;
      y0: number;
      cx: number;
      cy: number;
      x1: number;
      y1: number;
    }
  | {
      type: 'star';
      cx: number;
      cy: number;
      outerR: number;
      innerR: number;
      points?: number;
      fill?: string;
    }
  | {
      type: 'heart';
      cx: number;
      cy: number;
      size: number;
      fill?: string;
    };

export interface KidsDrawingStep {
  instruction: string;
  hint: string;
  primitives: KidsPrimitive[];
}

export interface KidsTemplate {
  id: string;
  title: string;
  category: KidsCategory;
  ageLevel: KidsAgeLevel;
  accentColor: string;
  suggestedColors: string[];
  steps: KidsDrawingStep[];
  /** Extra closed outlines for colouring book clarity when needed */
  colouringExtras?: KidsPrimitive[];
  /** Kid-friendly 'Did you know?' fun facts shown during drawing pauses */
  funFacts?: string[];
}

export interface KidsSavedArtwork {
  id: string;
  title: string;
  templateId?: string;
  category: KidsCategory | 'freestyle';
  mode: KidsActivityMode;
  ageLevel: KidsAgeLevel;
  imageDataUrl: string;
  createdAt: number;
}
