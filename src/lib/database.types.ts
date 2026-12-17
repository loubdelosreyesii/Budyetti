export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        { user_id: string; display_name: string; created_at: string; updated_at: string },
        { user_id: string; display_name?: string },
        { display_name?: string }
      >;
      user_main: Table<
        { user_id: string; email: string | null; created_at: string; updated_at: string },
        { user_id: string; email?: string | null },
        { email?: string | null }
      >;
      user_settings: Table<
        { user_id: string; default_currency: string; near_limit_percentage: number; username: string | null; created_at: string; updated_at: string },
        { user_id: string; default_currency?: string; near_limit_percentage?: number; username?: string | null },
        { default_currency?: string; near_limit_percentage?: number; username?: string | null }
      >;
      grocery_carts: Table<
        {
          id: string;
          user_id: string;
          name: string;
          frequency: string;
          start_date: string;
          end_date: string;
          currency: string;
          status: string;
          total: number;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          name: string;
          frequency: string;
          start_date: string;
          end_date: string;
          currency?: string;
          status?: string;
          total?: number;
        },
        Partial<{
          name: string;
          frequency: string;
          start_date: string;
          end_date: string;
          currency: string;
          status: string;
          total: number;
          completed_at: string | null;
        }>
      >;
      grocery_items: Table<
        {
          id: string;
          cart_id: string;
          name: string;
          quantity: number;
          unit: string;
          unit_price: number;
          in_cart: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          cart_id: string;
          name: string;
          quantity: number;
          unit: string;
          unit_price: number;
          in_cart?: boolean;
        },
        Partial<{
          name: string;
          quantity: number;
          unit: string;
          unit_price: number;
          in_cart: boolean;
        }>
      >;
      grocery_share_sessions: Table<
        {
          id: string;
          grocery_cart_id: string;
          owner_user_id: string;
          access_code: string;
          max_coauthors: number;
          duration_minutes: number;
          expires_at: string;
          is_active: boolean;
          created_at: string;
        },
        never,
        never
      >;
      grocery_coauthor_sessions: Table<
        {
          id: string;
          share_session_id: string;
          display_name: string;
          session_token: string;
          status: "ONLINE" | "EDITING" | "DISCONNECTED";
          active_item_id: string | null;
          joined_at: string;
          last_seen_at: string;
        },
        never,
        never
      >;
      budget_income_sources: Table<
        {
          id: string;
          user_id: string;
          name: string;
          income_type: string;
          amount: number;
          currency: string;
          frequency: string;
          starting_amount_enabled: boolean;
          starting_amount: number;
          starting_amount_month: string;
          notes: string;
          active: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          name: string;
          income_type: string;
          amount: number;
          currency?: string;
          frequency: string;
          starting_amount_enabled?: boolean;
          starting_amount?: number;
          notes?: string;
          active?: boolean;
        },
        Partial<{
          name: string;
          income_type: string;
          amount: number;
          currency: string;
          frequency: string;
          starting_amount_enabled: boolean;
          starting_amount: number;
          starting_amount_month: string;
          notes: string;
          active: boolean;
        }>
      >;
      budget_categories: Table<
        {
          id: string;
          user_id: string;
          system_key: string | null;
          name: string;
          color: string;
          icon: string;
          notes: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          system_key?: string | null;
          name: string;
          color?: string;
          icon?: string;
          notes?: string;
        },
        Partial<{
          name: string;
          color: string;
          icon: string;
          notes: string;
          deleted_at: string | null;
        }>
      >;
      budget_one_time_income: Table<
        {
          id: string;
          user_id: string;
          name: string;
          income_type: string;
          amount: number;
          currency: string;
          received_on: string;
          notes: string;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          name: string;
          income_type?: string;
          amount: number;
          currency: string;
          received_on: string;
          notes?: string;
        },
        Partial<{
          name: string;
          income_type: string;
          amount: number;
          currency: string;
          received_on: string;
          notes: string;
        }>
      >;
      budget_plans: Table<
        {
          id: string;
          user_id: string;
          plan_month: string;
          currency: string;
          income_snapshot: number;
          recurring_income_snapshot: number;
          starting_amount_snapshot: number;
          carry_forward_snapshot: number;
          one_time_income_snapshot: number;
          unallocated_snapshot: number;
          starting_amount_mode: string;
          period_start_date: string;
          period_end_date: string;
          frequency: string;
          income_source_mode: string;
          payday_cutoffs: Array<{
            key: "cutoff_1" | "cutoff_2";
            label: string;
            startDay: number;
            endDay: number;
            incomeSourceIds: string[];
          }>;
          closed_at: string | null;
          notes: string;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          plan_month: string;
          currency: string;
          income_snapshot?: number;
          recurring_income_snapshot?: number;
          starting_amount_snapshot?: number;
          carry_forward_snapshot?: number;
          one_time_income_snapshot?: number;
          unallocated_snapshot?: number;
          starting_amount_mode?: string;
          period_start_date?: string;
          period_end_date?: string;
          frequency?: string;
          income_source_mode?: string;
          payday_cutoffs?: Array<{
            key: "cutoff_1" | "cutoff_2";
            label: string;
            startDay: number;
            endDay: number;
            incomeSourceIds: string[];
          }>;
          closed_at?: string | null;
          notes?: string;
        },
        Partial<{
          plan_month: string;
          currency: string;
          income_snapshot: number;
          recurring_income_snapshot: number;
          starting_amount_snapshot: number;
          carry_forward_snapshot: number;
          one_time_income_snapshot: number;
          unallocated_snapshot: number;
          starting_amount_mode: string;
          period_start_date: string;
          period_end_date: string;
          frequency: string;
          income_source_mode: string;
          payday_cutoffs: Array<{
            key: "cutoff_1" | "cutoff_2";
            label: string;
            startDay: number;
            endDay: number;
            incomeSourceIds: string[];
          }>;
          closed_at: string | null;
          notes: string;
        }>
      >;
      budget_subcategories: Table<
        {
          id: string;
          user_id: string;
          category_id: string;
          name: string;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          category_id: string;
          name: string;
        },
        Partial<{
          name: string;
          deleted_at: string | null;
        }>
      >;
      budget_income_snapshots: Table<
        {
          id: string;
          plan_id: string;
          source_name: string;
          income_type: string;
          amount: number;
          currency: string;
          frequency: string;
          monthly_amount: number;
          starting_amount_enabled: boolean;
          starting_amount: number;
          starting_amount_month: string;
          created_at: string;
        },
        {
          plan_id: string;
          source_name: string;
          income_type: string;
          amount: number;
          currency: string;
          frequency: string;
          monthly_amount: number;
          starting_amount_enabled: boolean;
          starting_amount: number;
          starting_amount_month: string;
        },
        Partial<{
          source_name: string;
          income_type: string;
          amount: number;
          currency: string;
          frequency: string;
          monthly_amount: number;
          starting_amount_enabled: boolean;
          starting_amount: number;
          starting_amount_month: string;
        }>
      >;
      budget_allocations: Table<
        {
          id: string;
          plan_id: string;
          category_id: string;
          category_key: string | null;
          category_name: string;
          category_color: string;
          category_icon: string;
          category_notes: string;
          amount: number;
          split_mode: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount: number;
          cutoff_2_amount: number;
          created_at: string;
        },
        {
          plan_id: string;
          category_id: string;
          category_key?: string | null;
          category_name: string;
          category_color: string;
          category_icon: string;
          category_notes?: string;
          amount: number;
          split_mode?: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount?: number;
          cutoff_2_amount?: number;
        },
        Partial<{
          category_name: string;
          category_color: string;
          category_icon: string;
          category_notes: string;
          amount: number;
          split_mode: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount: number;
          cutoff_2_amount: number;
        }>
      >;
      budget_card_allocations: Table<
        {
          id: string;
          plan_id: string;
          card_id: string | null;
          card_name: string;
          amount: number;
          split_mode: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount: number;
          cutoff_2_amount: number;
          created_at: string;
        },
        {
          plan_id: string;
          card_id?: string | null;
          card_name: string;
          amount: number;
          split_mode?: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount?: number;
          cutoff_2_amount?: number;
        },
        Partial<{
          card_id: string | null;
          card_name: string;
          amount: number;
          split_mode: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount: number;
          cutoff_2_amount: number;
        }>
      >;
      budget_subcategory_allocations: Table<
        {
          id: string;
          plan_id: string;
          category_id: string;
          subcategory_id: string | null;
          subcategory_name: string;
          amount: number;
          split_mode: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount: number;
          cutoff_2_amount: number;
          created_at: string;
        },
        {
          plan_id: string;
          category_id: string;
          subcategory_id?: string | null;
          subcategory_name: string;
          amount: number;
          split_mode?: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount?: number;
          cutoff_2_amount?: number;
        },
        Partial<{
          category_id: string;
          subcategory_id: string | null;
          subcategory_name: string;
          amount: number;
          split_mode: "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
          cutoff_1_amount: number;
          cutoff_2_amount: number;
        }>
      >;
      loans: Table<
        {
          id: string;
          user_id: string;
          name: string;
          principal_amount: number;
          interest_rate_pa: number;
          duration_months: number;
          start_date: string;
          payment_day_of_month: number;
          monthly_amortization: number;
          linked_budget_category_id: string | null;
          auto_sync_budget: boolean;
          status: "ACTIVE" | "PAID_OFF" | "PAUSED";
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          name: string;
          principal_amount: number;
          interest_rate_pa?: number;
          duration_months: number;
          start_date: string;
          payment_day_of_month: number;
          monthly_amortization: number;
          linked_budget_category_id?: string | null;
          auto_sync_budget?: boolean;
          status?: "ACTIVE" | "PAID_OFF" | "PAUSED";
        },
        Partial<{
          name: string;
          principal_amount: number;
          interest_rate_pa: number;
          duration_months: number;
          start_date: string;
          payment_day_of_month: number;
          monthly_amortization: number;
          linked_budget_category_id: string | null;
          auto_sync_budget: boolean;
          status: "ACTIVE" | "PAID_OFF" | "PAUSED";
        }>
      >;
      loan_installments: Table<
        {
          id: string;
          loan_id: string;
          installment_number: number;
          due_date: string;
          payment_amount: number;
          principal_component: number;
          interest_component: number;
          remaining_balance: number;
          status: "PAID" | "UPCOMING" | "SCHEDULED" | "OVERDUE";
          paid_date: string | null;
          synced_to_budget: boolean;
          paid_income_source_id: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          loan_id: string;
          installment_number: number;
          due_date: string;
          payment_amount: number;
          principal_component: number;
          interest_component: number;
          remaining_balance: number;
          status?: "PAID" | "UPCOMING" | "SCHEDULED" | "OVERDUE";
          paid_date?: string | null;
          synced_to_budget?: boolean;
          paid_income_source_id?: string | null;
        },
        Partial<{
          due_date: string;
          payment_amount: number;
          principal_component: number;
          interest_component: number;
          remaining_balance: number;
          status: "PAID" | "UPCOMING" | "SCHEDULED" | "OVERDUE";
          paid_date: string | null;
          synced_to_budget: boolean;
          paid_income_source_id: string | null;
        }>
      >;
      budget_expenses: Table<
        {
          id: string;
          user_id: string;
          category_id: string | null;
          subcategory_id: string | null;
          category_name: string;
          amount: number;
          currency: string;
          spent_at: string;
          payment_method: "cash" | "debit" | "e_wallet";
          notes: string;
          import_key: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          category_id: string;
          subcategory_id?: string | null;
          category_name: string;
          amount: number;
          currency: string;
          spent_at: string;
          payment_method?: "cash" | "debit" | "e_wallet";
          notes?: string;
          import_key?: string | null;
        },
        Partial<{
          category_id: string;
          subcategory_id: string | null;
          category_name: string;
          amount: number;
          currency: string;
          spent_at: string;
          payment_method: "cash" | "debit" | "e_wallet";
          notes: string;
        }>
      >;
      card_payments: Table<
        {
          id: string;
          user_id: string;
          card_id: string | null;
          card_name: string;
          amount: number;
          currency: string;
          paid_at: string;
          notes: string;
          created_at: string;
        },
        {
          user_id: string;
          card_id: string;
          card_name: string;
          amount: number;
          currency: string;
          paid_at: string;
          notes?: string;
        },
        Partial<{
          card_id: string | null;
          card_name: string;
          amount: number;
          currency: string;
          paid_at: string;
          notes: string;
        }>
      >;
      credit_cards: Table<
        {
          id: string;
          user_id: string;
          name: string;
          issuer: string;
          network: string;
          credit_limit: number | null;
          currency: string;
          apr: number | null;
          billing_cycle_start_day: number | null;
          payment_due_day: number | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          user_id: string;
          name: string;
          issuer: string;
          network: string;
          credit_limit?: number | null;
          currency?: string;
          apr?: number | null;
          billing_cycle_start_day?: number | null;
          payment_due_day?: number | null;
        },
        {
          name?: string;
          issuer?: string;
          network?: string;
          credit_limit?: number | null;
          currency?: string;
          apr?: number | null;
          billing_cycle_start_day?: number | null;
          payment_due_day?: number | null;
          deleted_at?: string | null;
        }
      >;
      statements: Table<
        {
          id: string;
          user_id: string;
          card_id: string;
          statement_start_date: string;
          statement_end_date: string;
          payment_due_date: string;
          total_due: number;
          minimum_due: number;
          interest_amount: number;
          currency: string;
          created_at: string;
        },
        {
          user_id: string;
          card_id: string;
          statement_start_date: string;
          statement_end_date: string;
          payment_due_date: string;
          total_due: number;
          minimum_due: number;
          interest_amount: number;
          currency: string;
        },
        Partial<{
          statement_start_date: string;
          statement_end_date: string;
          payment_due_date: string;
          total_due: number;
          minimum_due: number;
          interest_amount: number;
          currency: string;
        }>
      >;
      transactions: Table<
        {
          id: string;
          user_id: string;
          statement_id: string;
          transaction_date: string;
          description: string;
          amount: number;
          currency: string;
          created_at: string;
        },
        {
          user_id: string;
          statement_id: string;
          transaction_date: string;
          description: string;
          amount: number;
          currency: string;
        },
        Partial<{
          transaction_date: string;
          description: string;
          amount: number;
          currency: string;
        }>
      >;
    };
    Views: Record<string, never>;
    Functions: {
      save_confirmed_statement: {
        Args: { p_statement: Json; p_transactions: Json };
        Returns: string;
      };
      soft_delete_credit_card: {
        Args: { p_card_id: string };
        Returns: string;
      };
      restore_credit_card: {
        Args: { p_card_id: string };
        Returns: string;
      };
      purge_expired_cards: {
        Args: Record<string, never>;
        Returns: number;
      };
      complete_grocery_cart: {
        Args: { p_cart_id: string };
        Returns: string;
      };
      reuse_grocery_items: {
        Args: { p_cart_id: string; p_items: Json };
        Returns: number;
      };
      import_grocery_items: {
        Args: { p_cart_id: string; p_items: Json };
        Returns: {
          id: string;
          cart_id: string;
          name: string;
          quantity: number;
          unit: string;
          unit_price: number;
          in_cart: boolean;
          created_at: string;
          updated_at: string;
        }[];
      };
      save_budget_plan: {
        Args: {
          p_month: string;
          p_currency: string;
          p_notes: string;
          p_starting_amount_mode: string;
          p_allocations: Json;
          p_card_allocations: Json;
          p_subcategories: Json;
          p_subcategory_allocations: Json;
        };
        Returns: string;
      };
      save_budget_cutoff_plan: {
        Args: { p_month: string; p_cutoffs: Json; p_splits: Json };
        Returns: string;
      };
      close_budget_period: {
        Args: { p_plan_id: string };
        Returns: string;
      };
      create_budget_period_from_setup: {
        Args: {
          p_month: string;
          p_start_date: string;
          p_end_date: string;
          p_frequency: string;
          p_currency: string;
          p_notes: string;
          p_starting_amount_mode: string;
          p_income_entries: Json | null;
          p_allocations: Json;
          p_card_allocations: Json;
          p_subcategories: Json;
          p_subcategory_allocations: Json;
        };
        Returns: string;
      };
      delete_budget_categories: {
        Args: { p_category_ids: string[] };
        Returns: number;
      };
      owner_grocery_share_state: { Args: { p_cart_id: string }; Returns: Json };
      create_grocery_share_session: {
        Args: { p_cart_id: string; p_duration_minutes: number; p_max_coauthors: number };
        Returns: Json;
      };
      update_grocery_share_session: {
        Args: { p_cart_id: string; p_duration_minutes: number; p_max_coauthors: number };
        Returns: Json;
      };
      regenerate_grocery_share_code: { Args: { p_cart_id: string }; Returns: Json };
      remove_grocery_coauthor: { Args: { p_cart_id: string; p_coauthor_id: string }; Returns: Json };
      join_grocery_share: { Args: { p_access_code: string; p_display_name: string }; Returns: Json };
      grocery_coauthor_state: { Args: { p_token: string }; Returns: Json };
      mutate_grocery_coauthor_item: { Args: { p_token: string; p_action: string; p_item: Json }; Returns: Json };
      end_grocery_coauthor_session: { Args: { p_token: string }; Returns: boolean };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
