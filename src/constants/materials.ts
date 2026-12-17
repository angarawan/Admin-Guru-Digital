export const SEMESTER_MATERIALS: Record<'Ganjil' | 'Genap', string[]> = {
  Ganjil: [
    'Permainan Sepak Bola',
    'Permainan Bola Basket',
    'Permainan Bola Voli',
    'Permainan Bulutangkis',
    'Atletik - Lari Jarak Pendek',
    'Atletik - Lari Estafet',
    'Atletik - Lompat Jauh',
    'Bela Diri - Pencak Silat',
    'Kebugaran Jasmani',
  ],
  Genap: [
    'Kebugaran Jasmani',
    'Senam Irama',
    'Senam Ketangkasan',
    'Kesehatan - HIV/AIDS',
    'Kesehatan - NAPZA',
    'Kesehatan',
  ],
};

export const TP_OPTIONS = [1, 2, 3, 4, 5] as const;

export const getMaterialsForSemester = (semester?: string): string[] => {
  return semester === 'Genap' ? SEMESTER_MATERIALS.Genap : SEMESTER_MATERIALS.Ganjil;
};
