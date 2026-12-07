-- O login compara o e-mail exato: todos ficam minúsculos e sem espaços
UPDATE "usuarios" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
UPDATE "clientes" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));
