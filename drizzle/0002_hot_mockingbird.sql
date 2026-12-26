CREATE TABLE "group_items" (
	"code" text NOT NULL,
	"guest_id" text NOT NULL,
	"guest_name" text NOT NULL,
	"dish_id" text NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "group_items_code_guest_id_dish_id_pk" PRIMARY KEY("code","guest_id","dish_id"),
	CONSTRAINT "group_items_quantity_check" CHECK ("group_items"."quantity" between 1 and 50)
);
--> statement-breakpoint
CREATE TABLE "group_orders" (
	"code" text PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"restaurant_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "group_items" ADD CONSTRAINT "group_items_code_group_orders_code_fk" FOREIGN KEY ("code") REFERENCES "public"."group_orders"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_items" ADD CONSTRAINT "group_items_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_orders" ADD CONSTRAINT "group_orders_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_orders" ADD CONSTRAINT "group_orders_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_orders_host_idx" ON "group_orders" USING btree ("host_id");