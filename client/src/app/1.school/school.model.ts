export interface ISchool {
  Id?: number;
  name: string;
  address: string;
  institutionType?: 'school' | 'college' | null;
}
