export type Column = { label: string; align?: "right"; /** Largeur relative. */ width?: number };

export type ReportTable = {
  title?: string;
  columns: Column[];
  rows: string[][];
  /** Ligne de total, même nombre de cellules que les colonnes. */
  total?: string[];
};

/** Document imprimable : le même contenu part à l'écran, en PDF et en tableur. */
export type ReportDoc = {
  title: string;
  /** Nom de fichier, sans extension. */
  file: string;
  subtitle?: string;
  facts: [label: string, value: string][];
  tables: ReportTable[];
  /** Mention sous les tableaux (liste incomplète, remarque du client). */
  note?: string;
  landscape?: boolean;
};
