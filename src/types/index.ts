export type UserRole =
  | 'org_admin'
  | 'kitchen_staff'
  | 'ngo_recipient'
  | 'platform_admin';

export type SignupRole = Exclude<UserRole, 'platform_admin'>;

export type OrganisationType = 'hostel' | 'college_canteen' | 'restaurant';

export type VerificationStatus =
  | 'not_applicable'
  | 'pending'
  | 'verified'
  | 'rejected';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: UserRole;
  organization_id: string | null;
  ngo_name: string;
  verification_status: VerificationStatus;
  created_at: string;
  updated_at: string;
}

export interface Organisation {
  id: string;
  name: string;
  org_type: OrganisationType;
  address: string;
  contact_phone: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
}

export interface PlatformSummaryStats {
  organisationCount: number;
  orgAdminCount: number;
  kitchenStaffCount: number;
  ngoPendingCount: number;
  ngoVerifiedCount: number;
  ngoTotalCount: number;
}

export type ModuleSlug =
  | 'menu-management'
  | 'attendance-orders'
  | 'inventory'
  | 'demand-prediction'
  | 'food-preparation'
  | 'food-monitoring'
  | 'waste-management'
  | 'safety-verification'
  | 'surplus-redistribution'
  | 'recipient-management'
  | 'delivery-tracking'
  | 'analytics-reports';

export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner';

export type RestaurantMealType = MealType | 'all_day';

export interface MenuRecord {
  id: string;
  organization_id: string;
  menu_date: string;
  meal_type: MealType;
  items: string;
  expected_servings: number | null;
  notes: string;
  is_sample?: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecord {
  id: string;
  organization_id: string;
  record_date: string;
  meal_type: MealType;
  expected_attendance: number;
  meals_served: number;
  is_holiday: boolean;
  event_note: string;
  notes: string;
  is_sample?: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RestaurantOrderRecord {
  id: string;
  organization_id: string;
  record_date: string;
  meal_type: RestaurantMealType;
  order_count: number;
  sales_amount: number;
  covers_count: number | null;
  event_note: string;
  notes: string;
  is_sample?: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ConfidenceLevel = 'insufficient' | 'low' | 'medium' | 'high';

export interface DemandPredictionRecord {
  id: string;
  organization_id: string;
  target_date: string;
  meal_type: RestaurantMealType;
  org_type: OrganisationType;
  unit_label: string;
  suggested_meals: number | null;
  confirmed_meals: number;
  confidence_level: ConfidenceLevel;
  reason: string;
  records_used: number;
  same_weekday_used: number;
  target_expected: number | null;
  is_holiday: boolean;
  event_note: string;
  menu_summary: string;
  sample_data_used: boolean;
  admin_notes: string;
  created_by: string | null;
  updated_by: string | null;
  confirmed_at: string;
  created_at: string;
  updated_at: string;
}

export interface SampleDataCounts {
  menus: number;
  attendance: number;
  restaurantOrders: number;
  total: number;
}

export type PrepUnit =
  | 'kg'
  | 'g'
  | 'litres'
  | 'servings'
  | 'portions'
  | 'plates';

export interface FoodPreparationRecord {
  id: string;
  organization_id: string;
  menu_id: string | null;
  prep_date: string;
  meal_type: MealType;
  item_name: string;
  quantity_prepared: number;
  quantity_served: number;
  unit: PrepUnit;
  prep_time: string;
  notes: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type WasteType = 'unserved_surplus' | 'plate_waste' | 'kitchen_waste';

export interface WasteLogRecord {
  id: string;
  organization_id: string;
  waste_date: string;
  meal_type: MealType;
  waste_type: WasteType;
  preparation_id: string | null;
  item_name: string;
  weight_kg: number;
  calculated_weight_kg: number | null;
  is_corrected: boolean;
  reason: string;
  notes: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SafetyChecklist {
  covered_and_clean: boolean;
  not_previously_served: boolean;
  safe_temperature: boolean;
  within_time_limit: boolean;
  no_spoilage_signs: boolean;
  allergen_info_noted: boolean;
}

export type SafetyStatus = 'passed' | 'failed';

export interface SafetyVerificationRecord {
  id: string;
  organization_id: string;
  waste_log_id: string;
  item_name: string;
  quantity_kg: number;
  prepared_time: string;
  storage_details: string;
  checklist: SafetyChecklist;
  status: SafetyStatus;
  reviewer_name: string;
  collect_by_time: string;
  notes: string;
  reviewed_at: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type SurplusListingStatus = 'available' | 'accepted' | 'expired';

export interface SurplusListingRecord {
  id: string;
  organization_id: string;
  waste_log_id: string;
  safety_check_id: string;
  organization_name: string;
  pickup_address: string;
  item_name: string;
  quantity_kg: number;
  prepared_time: string;
  storage_details: string;
  reviewer_name: string;
  collect_by_time: string;
  pickup_instructions: string;
  status: SurplusListingStatus;
  accepted_by: string | null;
  accepted_by_ngo_name: string;
  accepted_by_contact_name: string;
  accepted_by_email: string;
  accepted_by_phone: string;
  accepted_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SurplusListingResponseRecord {
  id: string;
  listing_id: string;
  ngo_id: string;
  response: 'accepted' | 'rejected';
  reason: string;
  created_at: string;
}

export type DeliveryStatus =
  | 'listed'
  | 'accepted'
  | 'collected'
  | 'delivered'
  | 'expired'
  | 'cancelled';

export type DeliveryEventType = DeliveryStatus | 'rejected';

export interface DeliveryTrackRecord {
  id: string;
  listing_id: string;
  organization_id: string;
  current_status: DeliveryStatus;
  listed_quantity_kg: number;
  collected_quantity_kg: number | null;
  delivered_quantity_kg: number | null;
  recipient_id: string | null;
  recipient_name: string;
  listed_at: string;
  accepted_at: string | null;
  collected_at: string | null;
  collected_confirmed_by: string | null;
  collected_confirmed_by_name: string;
  collected_note: string;
  delivered_at: string | null;
  delivered_confirmed_by: string | null;
  delivered_confirmed_by_name: string;
  delivered_note: string;
  expired_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancelled_by_name: string;
  cancel_reason: string;
  updated_at: string;
}

export interface DeliveryEventRecord {
  id: string;
  listing_id: string;
  organization_id: string;
  event_type: DeliveryEventType;
  quantity_kg: number | null;
  recipient_id: string | null;
  recipient_name: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  confirmation_note: string;
  occurred_at: string;
}

export type InventoryUnit =
  | 'kg'
  | 'g'
  | 'litres'
  | 'ml'
  | 'pieces'
  | 'packets'
  | 'bags'
  | 'boxes';

export interface InventoryItemRecord {
  id: string;
  organization_id: string;
  ingredient_name: string;
  quantity: number;
  unit: InventoryUnit;
  expiry_date: string | null;
  minimum_stock: number;
  notes: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type StockMovementType = 'stock_in' | 'stock_out';

export interface InventoryMovementRecord {
  id: string;
  item_id: string;
  organization_id: string;
  movement_type: StockMovementType;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string;
  actor_id: string | null;
  actor_name: string;
  moved_at: string;
}

export interface FoodMonitoringLogRecord {
  id: string;
  organization_id: string;
  monitor_date: string;
  meal_type: MealType;
  preparation_id: string | null;
  item_name: string;
  holding_minutes: number;
  temperature_c: number | null;
  storage_method: string;
  notes: string;
  photo_path: string | null;
  checked_at: string;
  recorded_by_name: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type FoodTypeCategory =
  | 'vegetarian'
  | 'vegan'
  | 'non_vegetarian'
  | 'cooked_meals'
  | 'dry_rations'
  | 'bakery'
  | 'fruits_vegetables';

export interface RecipientProfileRecord {
  ngo_id: string;
  capacity_kg: number;
  accepted_food_types: FoodTypeCategory[];
  location: string;
  collection_start_time: string;
  collection_end_time: string;
  notes: string;
  updated_at: string | null;
}

export interface VerifiedRecipientDirectoryRow {
  ngo_id: string;
  ngo_name: string;
  contact_name: string;
  email?: string;
  phone: string;
  verification_status: VerificationStatus;
  capacity_kg: number;
  accepted_food_types: FoodTypeCategory[];
  location: string;
  collection_start_time: string;
  collection_end_time: string;
  notes: string;
  updated_at: string | null;
}
