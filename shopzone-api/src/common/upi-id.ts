/** A UPI id looks like `name@bank`; used to validate the shop's own id before customers are sent to it. */
export const UPI_ID_PATTERN =
  /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
