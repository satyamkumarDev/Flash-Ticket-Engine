export class CreateEventDto {
  name: string;
  venue: string;
  eventDate: string;
  rows: number;
  seatsPerRow: number;
  basePrice: number;
}
