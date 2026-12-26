ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_quantity_check" CHECK ("cart_items"."quantity" between 1 and 50);--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_veg_type_check" CHECK ("dishes"."veg_type" in ('veg', 'egg', 'nonveg'));--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_allergens_check" CHECK ("dishes"."allergens" <@ array['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']::text[]);--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_spice_check" CHECK ("dishes"."spice_level" between 0 and 5);--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_price_check" CHECK ("dishes"."price" > 0);--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_prep_check" CHECK ("dishes"."prep_minutes" > 0);--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_quantity_check" CHECK ("order_items"."quantity" > 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_total_check" CHECK ("orders"."total" > 0);--> statement-breakpoint
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_city_check" CHECK ("restaurants"."city" in ('Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'));--> statement-breakpoint
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_rating_check" CHECK ("restaurants"."rating" between 0 and 5);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_diet_check" CHECK ("users"."diet" in ('veg', 'jain', 'eggetarian', 'nonveg'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_city_check" CHECK ("users"."city" in ('Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_allergens_check" CHECK ("users"."allergens" <@ array['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']::text[]);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_budget_check" CHECK ("users"."budget" >= 0);