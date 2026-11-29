import React from 'react';
import AdminRoute from './AdminRoute';

/** Gate for the TuronMUN check-in: MUN lead, academics, logistics and desk (owners always). */
const CheckInRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AdminRoute project="mun" roles={['lead', 'academics', 'logistics', 'desk']}>{children}</AdminRoute>
);

export default CheckInRoute;
