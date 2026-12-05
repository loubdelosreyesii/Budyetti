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
        { user_id: string; default_currency: string; created_at: string; updated_at: string },
        { user_id: string; default_currency?: string },
        { default_currency?: string }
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
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
