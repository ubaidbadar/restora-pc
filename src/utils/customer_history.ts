import type Customer from '../types/customer';

export const customerArea = (customer: Customer) =>
  customer.area?.trim() || customer.lastDeliveryArea || (customer.visitCount === undefined ? customer.lastOrder?.area : undefined);

export const lastVisit = (customer: Customer) =>
  customer.visitCount === undefined ? customer.lastOrderAt : customer.lastVisitAt;
