"""Explicit fictitious seed. Public test deployments must supply a private password."""

import os
from sqlalchemy import select
from .db import SessionLocal
from .models import User, Role, Permission, Supplier, Rate, Task, Sprint, Board, BoardMember, CatalogOrder, ManagerOrderAccess
from .security import hasher, PERMISSIONS
from .services import set_supplier


def run():
    if os.getenv("OS_MANAGER_ALLOW_DEMO_SEED") != "true":
        raise SystemExit("Defina OS_MANAGER_ALLOW_DEMO_SEED=true somente em desenvolvimento.")
    password = os.getenv("OS_MANAGER_DEMO_PASSWORD", "DemoLocal!2026")
    if os.getenv("CLOUD_DEPLOYMENT") == "true":
        from .start import validate_environment

        validate_environment(os.environ)
    with SessionLocal.begin() as db:
        if db.scalar(select(User.id).limit(1)):
            print("Seed não aplicado: já existem usuários; nenhum dado foi alterado.")
            return
        db.add_all([Role(id=role) for role in ["admin", "manager", "supplier"]])
        db.add_all([Permission(id=permission) for permission in sorted(PERMISSIONS)])
        db.flush()
        accounts = [
            ("admin", "admin", []),
            (
                "gestor",
                "manager",
                [
                    "create_tasks",
                    "configure_cards",
                    "manage_sprints",
                    "reopen_sprints",
                    "manage_suppliers",
                    "change_rates",
                    "view_financial",
                    "export_financial",
                    "export_data",
                ],
            ),
            (
                "gestor_sem_aprovacao",
                "manager",
                ["create_tasks", "manage_sprints", "export_data"],
            ),
            ("fornecedor", "supplier", []),
            ("fornecedor2", "supplier", []),
        ]
        users = {}
        for username, role, grants in accounts:
            row = User(
                username=username,
                role=role,
                grants=grants,
                password_hash=hasher.hash(password),
            )
            db.add(row)
            db.flush()
            users[username] = row
        board = db.get(Board, 1)
        if board is None:
            raise SystemExit("Aplique as migrações antes de carregar os dados fictícios.")
        board.order_code = "OS 01"
        db.info["board_id"] = board.id
        if board.author_id is None:
            board.author_id = users["admin"].id
        for row in users.values():
            db.add(BoardMember(board_id=board.id, user_id=row.id, granted_by=users["admin"].id))
        order = db.scalar(select(CatalogOrder).where(CatalogOrder.code == board.order_code))
        if order:
            for row in users.values():
                if row.role == "manager":
                    db.add(ManagerOrderAccess(user_id=row.id, order_id=order.id, granted_by=users["admin"].id))
        supplier = Supplier(
            name="Ana Exemplo",
            function="Desenvolvimento",
            user_id=users["fornecedor"].id,
            order_codes=["OS 01"],
        )
        second = Supplier(name="Bruno Exemplo", function="Design", user_id=users["fornecedor2"].id, order_codes=["OS 01"])
        db.add_all([supplier, second])
        db.flush()
        db.add_all(
            [
                Rate(
                    supplier_id=supplier.id,
                    cents=12000,
                    author_id=users["admin"].id,
                    reason="Valor fictício para demonstração",
                ),
                Rate(
                    supplier_id=second.id,
                    cents=9000,
                    author_id=users["admin"].id,
                    reason="Valor fictício",
                ),
            ]
        )
        db.flush()
        for title, owner in [
            ("Portal de atendimento", supplier.id),
            ("Revisar acessibilidade", supplier.id),
            ("Desenhar fluxo de solicitações", second.id),
        ]:
            task = Task(
                title=title,
                description="Demanda fictícia para explorar o fluxo do Sprintfy.",
                report_os="OS 01",
                report_project="Projeto de demonstração",
                report_service="Análise de requisitos",
                creator_id=users["admin"].id,
            )
            db.add(task)
            db.flush()
            set_supplier(db, users["admin"], task, owner)
        db.add(
            Sprint(
                name="Sprint de demonstração",
                objective="Validar o fluxo local com dados fictícios",
                starts="2026-10-15",
                ends="2026-10-29",
                owner_id=users["gestor"].id,
            )
        )
    print("Seed fictício criado. Use a senha configurada; nenhum segredo foi registrado.")


if __name__ == "__main__":
    run()
