// The next date a subscription bills on (SQL, for a row aliased `s`).
export const NEXT_DATE_SQL = `(s.start_date + s.periods_billed * CASE s.frequency WHEN 'yearly' THEN interval '1 year' ELSE interval '1 month' END)::date`;
