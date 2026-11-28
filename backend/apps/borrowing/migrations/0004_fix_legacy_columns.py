from django.db import migrations


def fix_legacy_columns(apps, schema_editor):
    connection = schema_editor.connection
    vendor = connection.vendor
    table = "borrowing_borrowrecord"

    with connection.cursor() as cursor:
        columns = {
            column.name
            for column in connection.introspection.get_table_description(
                cursor, table
            )
        }

    if vendor == "mysql":
        statements = {
            "damage_description":
                "ALTER TABLE borrowing_borrowrecord MODIFY damage_description LONGTEXT NULL",
            "overdue_fine":
                "ALTER TABLE borrowing_borrowrecord MODIFY overdue_fine DECIMAL(10,2) NULL",
            "return_status":
                "ALTER TABLE borrowing_borrowrecord MODIFY return_status VARCHAR(24) NULL",
        }
    elif vendor == "postgresql":
        statements = {
            "damage_description":
                "ALTER TABLE borrowing_borrowrecord ALTER COLUMN damage_description TYPE TEXT",
            "overdue_fine":
                "ALTER TABLE borrowing_borrowrecord ALTER COLUMN overdue_fine TYPE NUMERIC(10,2)",
            "return_status":
                "ALTER TABLE borrowing_borrowrecord ALTER COLUMN return_status TYPE VARCHAR(24)",
        }
    else:
        return

    # This is a legacy compatibility migration. Only alter columns
    # that actually exist in this database.
    for column_name, statement in statements.items():
        if column_name in columns:
            schema_editor.execute(statement)

            if vendor == "postgresql":
                schema_editor.execute(
                    f"ALTER TABLE borrowing_borrowrecord "
                    f"ALTER COLUMN {column_name} DROP NOT NULL"
                )


class Migration(migrations.Migration):

    dependencies = [
        ("borrowing", "0003_return_inspection_workflow"),
    ]

    operations = [
        migrations.RunPython(
            fix_legacy_columns,
            reverse_code=migrations.RunPython.noop,
        ),
    ]
